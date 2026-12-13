(function(){
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]);});}
  var M=window.MANIFEST||[], G=window.TGROUPS||[], by={}; M.forEach(function(x){by[x.id]=x;});
  function stat(id,nq){
    var total=0,seen=0,ans=0;
    try{var s=JSON.parse(localStorage.getItem('biochem_seen:'+id)||'{}');total=Object.keys(s).length;}catch(e){}
    var m=by[id];var ns=m?m.n_slides:0;
    ['mcq','judge','fill','self','ck'].forEach(function(k){try{var o=JSON.parse(localStorage.getItem('biochem_'+k+':'+id)||'{}');Object.keys(o).forEach(function(q){if(o[q]&&(o[q].last||o[q].state||o[q].ok))ans++;});}catch(e){}});
    ans=Math.min(ans,nq||0);return {seen:total,slides:ns,done:ans,totalQ:nq||0,pct:ns?Math.round(total*100/ns):0};
  }
  function card(id){
    var m=by[id];if(!m)return '';
    var s=stat(id,m.n_q);
    return '<div class="tg-card"><h3><a href="'+id+'.html">'+esc(m.title)+'</a></h3>'+
      '<div class="tg-meta">'+esc(m.sub2||'')+'</div>'+
      '<div class="tg-meta">'+m.n_slides+' 页 PPT ｜ '+m.n_q+' 道自测</div>'+
      '<div class="tg-bar"><i style="width:'+s.pct+'%"></i></div>'+
      '<div class="tg-meta">已读 '+s.seen+'/'+s.slides+' ｜ 作答 '+s.done+'/'+s.totalQ+'</div>'+
      '<div class="tg-links"><a href="'+id+'.html">进入学习</a><a href="'+id+'.html#chapter-test">本章测试</a></div></div>';
  }
  function groupStats(g){var p=0,q=0,seen=0,slides=0,ans=0;g.ids.forEach(function(id){var m=by[id];if(!m)return;var s=stat(id,m.n_q);p+=m.n_slides;q+=m.n_q;seen+=s.seen;slides+=s.slides;ans+=s.done;});return {pages:p,q:q,seen:seen,slides:slides,ans:ans};}
  function boot(){
    var page=document.body.dataset.page;
    if(page==='teacher-groups-index'){
      var host=document.getElementById('groups');if(!host)return;
      G.forEach(function(g){
        var s=groupStats(g), pct=s.slides?Math.round(s.seen*100/s.slides):0;
        var d=document.createElement('div');d.className='tg-card';
        d.innerHTML='<h3><a href="'+g.id+'.html">'+esc(g.title)+'</a></h3>'+
          '<div class="tg-meta">'+esc(g.sub)+'</div>'+
          '<div class="tg-meta">'+g.ids.length+' 个独立PPT ｜ '+s.pages+' 页 ｜ '+s.q+' 道自测</div>'+
          '<div class="tg-bar"><i style="width:'+pct+'%"></i></div>'+
          '<div class="tg-meta">概念已读 '+s.seen+'/'+s.slides+' ｜ 作答 '+s.ans+'/'+s.q+'</div>'+
          '<div class="tg-links"><a href="'+g.id+'.html">查看本节PPT</a></div>';
        host.appendChild(d);
      });
      return;
    }
    if(page==='teacher-group'){
      var gid=document.body.dataset.group, g=null;
      for(var i=0;i<G.length;i++)if(G[i].id===gid)g=G[i];
      if(!g)return;var s=groupStats(g);
      var title=document.getElementById('gtitle'),sub=document.getElementById('gsub'),host2=document.getElementById('gcards');
      if(title)title.textContent=g.title;if(sub)sub.textContent=g.sub+' · '+g.ids.length+' 个独立PPT · '+s.pages+' 页 · '+s.q+' 道自测';
      if(host2)g.ids.forEach(function(id){var h=card(id);if(h)host2.insertAdjacentHTML('beforeend',h);});
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
