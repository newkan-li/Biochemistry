(function(){
  function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]);});}
  function byId(id){return document.getElementById(id);}
  var T=window.TEACHER||{decks:[]}, D=T.decks||[];
  var deck=null;
  function deckById(id){for(var i=0;i<D.length;i++) if(D[i].id===id) return D[i]; return null;}
  function fmtQ(q,i){
    var h='<div class="quiz" data-qi="'+i+'"><div class="qmeta">第 '+(i+1)+' 题 · '+esc(q.src||'自测')+'</div><div class="q">'+esc(q.q)+'</div>';
    if(q.type==='mcq'&&q.o&&q.o.length){
      h+='<div class="opts">';
      q.o.forEach(function(o,j){h+='<button class="opt" data-l="'+esc(o.trim().charAt(0))+'" data-j="'+j+'">'+esc(o)+'</button>';});
      h+='</div><div class="ans"><b>答案：</b>'+esc(q.a)+(q.e?'<br><b>解析：</b>'+esc(q.e):'')+'</div>';
    }else{
      h+='<details><summary>查看参考答案</summary><div class="shortans">'+esc(q.a||'')+(q.e?'<br><br>'+esc(q.e):'')+'</div></details>';
    }
    return h+'</div>';
  }
  function bindQuiz(){
    var host=byId('quizhost'); if(!host) return;
    var score=0, answered=0;
    host.querySelectorAll('.quiz').forEach(function(box){
      var ans=box.querySelector('.ans');
      box.querySelectorAll('.opt').forEach(function(btn){
        btn.addEventListener('click',function(){
          if(box.dataset.done) return; box.dataset.done='1';
          var correct=btn.getAttribute('data-l')===String((deck.questions[+box.getAttribute('data-qi')]||{}).a||'').trim().charAt(0);
          box.querySelectorAll('.opt').forEach(function(b){if(b.getAttribute('data-l')===String((deck.questions[+box.getAttribute('data-qi')]||{}).a||'').trim().charAt(0)) b.classList.add('right');});
          if(!correct) btn.classList.add('wrong');
          if(ans) ans.classList.add('on');
          answered++; if(correct) score++;
          var sc=byId('score'); if(sc) sc.textContent='已答 '+answered+' 题，正确 '+score+' 题';
        });
      });
    });
  }
  function renderIndex(){
    var host=byId('decklist'); if(!host) return;
    var groups={},order=[];
    D.forEach(function(d){if(!groups[d.chapter]){groups[d.chapter]=[];order.push(d.chapter);}groups[d.chapter].push(d);});
    var h='';
    order.forEach(function(ch){
      h+='<h2 class="chapter">'+esc(ch)+'</h2><div class="cards">';
      groups[ch].forEach(function(d){
        var pts=(d.points||[]).slice(0,2).map(function(x){return '<li>'+esc(x)+'</li>';}).join('');
        h+='<div class="card"><h3>'+esc(d.title)+'</h3><div class="meta">'+d.pages.length+' 页 PPT · '+d.questions.length+' 道自测题</div><ul class="pts">'+pts+'</ul><a class="go" href="reader.html?d='+encodeURIComponent(d.id)+'">开始学习 →</a></div>';
      });
      h+='</div>';
    });
    host.innerHTML=h;
  }
  function renderReader(){
    var host=byId('reader'); if(!host) return;
    var id=new URLSearchParams(location.search).get('d')||'aa'; deck=deckById(id)||D[0]; if(!deck){host.innerHTML='<p>未找到内容</p>';return;}
    document.title=deck.title+' · 老师PPT教程';
    var h='<div class="top reader-top"><div><div><span class="badge">'+esc(deck.chapter)+'</span><span class="badge">'+esc(T.book||'')+'</span></div><h1>'+esc(deck.title)+'</h1><p>'+esc(deck.file)+' · 共 '+deck.pages.length+' 页</p></div><div><a class="navbtn" href="index.html">← 返回目录</a></div></div>';
    h+='<section class="section"><h2>📌 本节知识点</h2><ul class="points">'+(deck.points||[]).map(function(x){return '<li>'+esc(x)+'</li>';}).join('')+'</ul></section>';
    h+='<section class="section"><h2>✅ 知识点自测 <span class="score" id="score">未作答</span></h2><p class="hint">参考朱圣庚《生物化学》第4版课后题/考研题整理，按本节知识点筛选；先自己做，再点选项看解析。</p><div id="quizhost">'+deck.questions.map(fmtQ).join('')+'</div></section>';
    h+='<section class="section"><h2>🖼 PPT逐页学习</h2><p class="hint">先看老师PPT原图，再展开“PPT文字提纲”核对关键词；图片可点击放大。</p>';
    deck.pages.forEach(function(p){
      h+='<figure class="pptpage"><img class="pimg" loading="lazy" src="'+esc(p.img)+'" alt="'+esc(deck.title)+' 第'+p.n+'页"><figcaption class="pcap"><span>第 '+p.n+' 页</span><span>点击图片放大</span></figcaption><details><summary>PPT文字提纲</summary><pre>'+esc(p.text||'（本页以图片为主）')+'</pre></details></figure>';
    });
    h+='</section>';
    var idx=D.indexOf(deck), prev=D[idx-1], next=D[idx+1];
    h+='<div class="prevnext">'+(prev?'<a class="navbtn" href="reader.html?d='+encodeURIComponent(prev.id)+'">← '+esc(prev.title)+'</a>':'<span></span>')+(next?'<a class="navbtn" href="reader.html?d='+encodeURIComponent(next.id)+'">'+esc(next.title)+' →</a>':'<span></span>')+'</div>';
    host.innerHTML=h;
    bindQuiz();
    host.querySelectorAll('.pimg').forEach(function(im){
      im.addEventListener('click',function(){var lb=byId('lightbox');byId('lbimg').src=im.src;lb.classList.add('on');});
    });
  }
  function boot(){
    if(document.body.dataset.page==='teacher-index') renderIndex();
    else if(document.body.dataset.page==='teacher-reader') renderReader();
    var lb=byId('lightbox'); if(lb) lb.addEventListener('click',function(){lb.classList.remove('on');});
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot); else boot();
})();
