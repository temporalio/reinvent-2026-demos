package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

func (a *Agent) hubOrigin() string {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if a.hubOverride != "" {
		return a.hubOverride
	}
	return a.cfg.Hub
}
func validHub(value string) bool {
	u, err := origin(value, false)
	if err != nil {
		return false
	}
	ip := net.ParseIP(u.Hostname())
	if ip != nil {
		return ip.IsPrivate() || ip.IsLoopback()
	}
	host := strings.ToLower(u.Hostname())
	return strings.HasSuffix(host, ".local") && regexp.MustCompile(`^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$`).MatchString(strings.TrimSuffix(host, ".local"))
}
func (a *Agent) connection(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.URL.Path == "/station-connection" && r.Method == "GET" {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'")
		w.Write([]byte(connectionPage))
		return
	}
	if r.URL.Path != "/station-connection/settings" {
		http.NotFound(w, r)
		return
	}
	if r.Method == "GET" {
		w.Header().Set("Content-Type", "application/json")
		state := a.snapshot()
		json.NewEncoder(w).Encode(map[string]any{"hub": a.hubOrigin(), "original": a.cfg.Hub, "mode": state.Mode, "preference": state.Preference, "internet": state.Internet, "error": state.Error})
		return
	}
	if r.Method != "POST" {
		http.Error(w, "POST required", 405)
		return
	}
	if r.Header.Get("Origin") != "http://"+r.Host || r.Header.Get("X-Station-Connection") != "1" {
		http.Error(w, "Open this page on the station", 403)
		return
	}
	var body struct {
		Hub        string `json:"hub"`
		Preference string `json:"preference"`
		Reset      bool   `json:"reset"`
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&body) != nil {
		http.Error(w, "Invalid address", 400)
		return
	}
	if body.Preference != "" {
		if (body.Preference != "auto" && body.Preference != "offline") || body.Hub != "" || body.Reset {
			http.Error(w, "Choose automatic or forced offline mode", 400)
			return
		}
		nonce := make([]byte, 16)
		if _, err := rand.Read(nonce); err != nil {
			http.Error(w, "Could not queue runtime change", 500)
			return
		}
		cmd := command{ID: hex.EncodeToString(nonce), Kind: body.Preference, Expires: time.Now().Unix() + 120}
		select {
		case a.commands <- cmd:
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusAccepted)
			json.NewEncoder(w).Encode(map[string]string{"status": "queued", "preference": body.Preference})
		default:
			http.Error(w, "Station is busy; try again", http.StatusConflict)
		}
		return
	}
	value := strings.TrimRight(body.Hub, "/")
	if body.Reset {
		value = a.cfg.Hub
	}
	if !validHub(value) {
		http.Error(w, "Use the laptop's local IP address or .local hostname and port", 400)
		return
	}
	// Validate the paired laptop's signed reply before saving. Never accept commands from this probe.
	probe := &Agent{cfg: a.cfg, client: a.client, status: a.snapshot()}
	probe.cfg.Hub = value
	if _, err := probe.pollOnce(); err != nil {
		http.Error(w, "Could not verify the paired laptop. Check its IP, port, Wi-Fi, and running control panel. The saved address has not changed.", 502)
		return
	}
	raw, _ := json.Marshal(map[string]string{"hub": value})
	path := filepath.Join(a.cfg.Support, "control-hub.json")
	if err := os.WriteFile(path+".new", raw, 0600); err != nil {
		http.Error(w, "Could not save address", 500)
		return
	}
	if err := os.Rename(path+".new", path); err != nil {
		http.Error(w, "Could not save address", 500)
		return
	}
	a.mu.Lock()
	a.hubOverride = value
	a.hubSeen = time.Time{}
	a.mu.Unlock()
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"hub": value})
}

const connectionPage = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Station connection and runtime</title>
<style>html.kiosk *{cursor:none!important;-webkit-user-select:none!important;user-select:none!important}html.kiosk input{-webkit-user-select:text!important;user-select:text!important}</style>
<script>try{document.documentElement.classList.toggle('kiosk',localStorage.getItem('reinvent-cursor-hidden-v1')!=='false')}catch{document.documentElement.classList.add('kiosk')}</script>
<style>body{background:#0a0c24;color:#eee;font:22px system-ui;margin:24px}main{max-width:700px;margin:auto}button,input{font:inherit;padding:12px;margin:4px;border:2px solid #8980ff;border-radius:8px;background:#191936;color:white;min-height:58px}input{box-sizing:border-box;width:100%}.keys-row{display:grid;gap:2px;margin:5px 0}.keys-row button{padding:5px;margin:0;min-width:0;font-size:20px}button{touch-action:manipulation}#status,#runtime-status{overflow-wrap:anywhere}a{color:#9df}section{margin:24px 0;padding-bottom:20px;border-bottom:1px solid #454268}h1{font-size:32px}h2{font-size:26px}.scroll-controls{position:fixed;right:8px;bottom:8px;display:flex;gap:4px}.scroll-control{width:58px;background:#191936}body{padding-bottom:72px}</style>
<main><h1>Station connection and runtime</h1>
<section><h2>Demo connection</h2><p>This booth uses its own internet connection. The control laptop can be disconnected.</p><p id="runtime-status" role="status">Checking this station…</p>
<button id="auto">Automatic: online when available</button><button id="offline">Force offline</button><p>Changing mode reopens the booth page. Automatic mode returns online when the hosted demos are reachable. Force offline stays local until you change it.</p></section>
<section><h2>Control laptop address</h2><p>Enter the laptop’s current Wi-Fi IP address or its .local hostname. Keep port 15101 unless you changed it. A .local hostname can follow IP changes when the network supports Bonjour.</p>
<label>IP address or .local hostname<input id="ip" readonly></label><label>Port<input id="port" readonly value="15101"></label>
<div id="keys"></div><button id="save">Test &amp; save address</button><button id="reset">Restore original address</button><p id="status" role="status"></p></section><a href="/config">Back to station settings</a></main>
<div class="scroll-controls" aria-label="Page scrolling"><button class="scroll-control" aria-label="Scroll up" onclick="window.scrollBy({top:-window.innerHeight*.65,behavior:'smooth'})">↑</button><button class="scroll-control" aria-label="Scroll down" onclick="window.scrollBy({top:window.innerHeight*.65,behavior:'smooth'})">↓</button></div>
<script>const ip=document.querySelector('#ip'),port=document.querySelector('#port'),statusText=document.querySelector('#status'),runtimeStatus=document.querySelector('#runtime-status');let field=ip,modePending=false;
for(const input of [ip,port])input.onclick=()=>{field=input;for(const other of [ip,port])other.style.outline=other===input?'3px solid #0dd':''};
for(const row of ['1234567890'.split(''),'qwertyuiop'.split(''),'asdfghjkl'.split(''),'zxcvbnm'.split(''),['.','-','.local','⌫','Clear']]){const el=document.createElement('div');el.className='keys-row';el.style.gridTemplateColumns='repeat('+row.length+',minmax(0,1fr))';for(const key of row){const b=document.createElement('button');b.textContent=key;b.onclick=()=>{if(field===port && !['⌫','Clear'].includes(key) && !/^[0-9]$/.test(key))return;field.value=key==='Clear'?'':key==='⌫'?field.value.slice(0,-1):(field.value+key).slice(0,field===ip?253:5)};el.append(b)}document.querySelector('#keys').append(el)}
function showRuntime(v){runtimeStatus.textContent='Current runtime: '+v.mode+'. Mode: '+(v.preference==='offline'?'Forced offline':'Automatic')+'. Hosted demos reachable: '+(v.internet?'yes':'no')+'.';if(v.error){runtimeStatus.textContent+=' '+v.error;if(modePending && v.error!=='Preparing station launcher'){modePending=false;busy(false)}}}
fetch('/station-connection/settings').then(r=>r.json()).then(v=>{const u=new URL(v.hub);ip.value=u.hostname;port.value=u.port||'80';statusText.textContent='Saved: '+v.hub;showRuntime(v)}).catch(()=>statusText.textContent='Could not read station settings');
setInterval(()=>fetch('/station-connection/settings').then(r=>r.json()).then(showRuntime).catch(()=>{}),5000);
function busy(value){document.querySelectorAll('button:not(.scroll-control)').forEach(b=>b.disabled=value)}
async function post(body){const r=await fetch('/station-connection/settings',{method:'POST',headers:{'Content-Type':'application/json','X-Station-Connection':'1'},body:JSON.stringify(body)});if(!r.ok)throw Error(await r.text());return r.json()}
async function save(reset){busy(true);statusText.textContent='Checking paired laptop…';try{const v=await post({hub:'http://'+ip.value+':'+port.value,reset});statusText.textContent='Connected and saved: '+v.hub;const u=new URL(v.hub);ip.value=u.hostname;port.value=u.port||'80'}catch(e){statusText.textContent=e.message}finally{busy(false)}}
async function mode(preference){if(!confirm('Reopen this booth in '+(preference==='auto'?'automatic':'forced offline')+' mode?'))return;busy(true);modePending=true;runtimeStatus.textContent='Changing this station’s runtime…';try{await post({preference});runtimeStatus.textContent='Change queued. The booth page will reopen.'}catch(e){runtimeStatus.textContent=e.message;modePending=false;busy(false)}}
document.querySelector('#save').onclick=()=>save(false);document.querySelector('#reset').onclick=()=>save(true);document.querySelector('#auto').onclick=()=>mode('auto');document.querySelector('#offline').onclick=()=>mode('offline');</script>`
