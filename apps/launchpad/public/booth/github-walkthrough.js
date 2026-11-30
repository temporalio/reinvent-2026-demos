(() => {
  const video=document.getElementById('walkthrough'),toggle=document.getElementById('toggle'),position=document.getElementById('position'),time=document.getElementById('time'),notice=document.getElementById('notice');
  video.muted=true;
  function play(){video.play().catch(()=>{toggle.textContent='Play'})}
  function togglePlayback(){if(video.paused)play();else video.pause()}
  toggle.addEventListener('click',togglePlayback);
  video.addEventListener('click',togglePlayback);
  video.addEventListener('contextmenu',event=>event.preventDefault());
  video.addEventListener('play',()=>{toggle.textContent='Pause'});
  video.addEventListener('pause',()=>{toggle.textContent='Play'});
  document.getElementById('restart').addEventListener('click',()=>{video.currentTime=0;play()});
  const stamp=value=>`${Math.floor(value/60)}:${String(Math.floor(value%60)).padStart(2,'0')}`;
  video.addEventListener('timeupdate',()=>{
    if(!Number.isFinite(video.duration))return;
    position.value=String(Math.round(video.currentTime/video.duration*1000));
    time.textContent=`${stamp(video.currentTime)} / ${stamp(video.duration)}`;
  });
  position.addEventListener('input',()=>{if(Number.isFinite(video.duration))video.currentTime=Number(position.value)/1000*video.duration});
  video.addEventListener('error',()=>{notice.textContent='The recording could not load. Update and restart this booth, then try again.'});
  fetch('/booth/github-walkthrough.json').then(response=>{if(!response.ok)throw Error();return response.json()}).then(metadata=>{
    for(const chapter of metadata.chapters){
      const button=document.createElement('button');button.type='button';button.textContent=chapter.label;
      button.addEventListener('click',()=>{video.currentTime=chapter.seconds;play()});
      document.getElementById('chapters').append(button);
    }
  }).catch(()=>{notice.textContent='Chapter buttons could not load. Use the video position slider.'});
})();
