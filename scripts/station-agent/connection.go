package main

import (
	"encoding/json"
	"net"
	"net/http"
	"os"
	"path/filepath"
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
	return ip != nil && (ip.IsPrivate() || ip.IsLoopback())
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
		json.NewEncoder(w).Encode(map[string]string{"hub": a.hubOrigin(), "original": a.cfg.Hub})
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
		Hub   string `json:"hub"`
		Reset bool   `json:"reset"`
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&body) != nil {
		http.Error(w, "Invalid address", 400)
		return
	}
	value := strings.TrimRight(body.Hub, "/")
	if body.Reset {
		value = a.cfg.Hub
	}
	if !validHub(value) {
		http.Error(w, "Use the laptop's local IP address and port", 400)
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

const connectionPage = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Control laptop connection</title>
<style>body{background:#0a0c24;color:#eee;font:24px system-ui;margin:24px}main{max-width:650px;margin:auto}button,input{font:inherit;padding:16px;margin:5px;border:2px solid #8980ff;background:#191936;color:white;min-height:64px}input{box-sizing:border-box;width:100%}.keys{display:grid;grid-template-columns:repeat(3,1fr)}button{touch-action:manipulation}#status{overflow-wrap:anywhere}a{color:#9df}</style>
<main><h1>Control laptop connection</h1><p>Enter the laptop's Wi-Fi IP address. Keep port 15101 unless you changed it.</p>
<label>IP address<input id="ip" readonly></label><label>Port<input id="port" readonly value="15101"></label>
<div class="keys" id="keys"></div><button id="save">Test &amp; save</button><button id="reset">Restore original address</button><p id="status" role="status"></p><a href="/config">Back to station settings</a></main>
<script>let field=document.querySelector('#ip');let current;const status=document.querySelector('#status');for(const id of ['ip','port'])document.getElementById(id).onclick=()=>{field=document.getElementById(id);field.style.outline='3px solid #0dd'};
for(const key of ['1','2','3','4','5','6','7','8','9','.','0','⌫','Clear']){const b=document.createElement('button');b.textContent=key;b.onclick=()=>{field.value=key==='Clear'?'':key==='⌫'?field.value.slice(0,-1):(field.value+key).slice(0,field.id==='ip'?15:5)};document.querySelector('#keys').append(b)}
fetch('/station-connection/settings').then(r=>r.json()).then(v=>{current=v.hub;const u=new URL(v.hub);ip.value=u.hostname;port.value=u.port||'80';status.textContent='Saved: '+v.hub}).catch(()=>status.textContent='Could not read saved address');
async function save(reset){document.querySelectorAll('button').forEach(b=>b.disabled=true);status.textContent='Checking paired laptop…';try{const r=await fetch('/station-connection/settings',{method:'POST',headers:{'Content-Type':'application/json','X-Station-Connection':'1'},body:JSON.stringify({hub:'http://'+ip.value+':'+port.value,reset})});if(!r.ok)throw Error(await r.text());const v=await r.json();status.textContent='Connected and saved: '+v.hub;const u=new URL(v.hub);ip.value=u.hostname;port.value=u.port||'80'}catch(e){status.textContent=e.message}finally{document.querySelectorAll('button').forEach(b=>b.disabled=false)}}document.querySelector('#save').onclick=()=>save(false);document.querySelector('#reset').onclick=()=>save(true);</script>`
