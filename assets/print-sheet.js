/* LWTC printed forms.
   LWTCSheet.printGeneric(values, meta)  print a submission of a form created in the Form Manager (LWTCSheet.print is the same)
   LWTCSheet.fillGeneric(values, meta)   build it without printing (LWTCSheet.fill is the same)
   values: studentName, studentId, phone, email, initials[], agreed[] (the statements as agreed), signature, signatureDate,
           printedName, under18, guardianSignature, guardianDate, customAnswers[{label,value}], documents[{label,name,size}]
   meta:   config (the form configuration), office (Site content office details), title (the file name when saving as PDF),
           note (the middle of the page footer)
   Pages: the document is cut into real letter-size pages. Page 1 starts with the LWTC header; every page ends with the
   footer (office, reference, "Page X of N") pinned to its bottom edge, so it can never slide onto the next page.
   A section heading always stays with what follows it, and a statement or answer is never split across pages.
   The printed page has no browser margins (see print-sheet.css), so the browser can't add its own date, URL or page number.
   Dates may be "YYYY-MM-DD" (shown as "Oct 31, 2026") or already formatted text (shown as is). */
(function(){
  var script=document.currentScript;
  var base=(script&&script.src?script.src:'assets/print-sheet.js').replace(/print-sheet\.js(\?.*)?$/,'');
  var HUES=['o','gr','go','bl'];
  var OFFICE_DEFAULT={name:'Student Services Office',address1:'3702 Estey Avenue',address2:'Naples, FL 34104',phone:'239-377-0900',hours:'Mon–Fri, 7:00 a.m.–3:00 p.m.'};
  var last=null;   // what was built most recently, so the pages can be laid out again just before printing

  function E(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}
  function A(parent){for(var i=1;i<arguments.length;i++)if(arguments[i])parent.appendChild(arguments[i]);return parent}
  function fmtDate(v){
    var m=/^(\d{4})-(\d{2})-(\d{2})/.exec(v||'');
    if(!m)return v||'';
    return new Date(+m[1],+m[2]-1,+m[3]).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
  }
  function human(n){return n<1024?n+' B':n<1048576?Math.round(n/1024)+' KB':(n/1048576).toFixed(1)+' MB'}
  function root(){
    var el=document.getElementById('printSheet');
    if(!el){el=E('div');el.id='printSheet';el.setAttribute('aria-hidden','true');document.body.appendChild(el)}
    return el;
  }
  function heading(n,text,hue,shape){var h=E('div','p-h '+hue);A(h,E('span','bub'+shape,String(n)),E('h3',null,text));return h}
  function header(office){
    var f=E('div','p-top'),o=office||OFFICE_DEFAULT;
    var head=E('div','p-head');
    var logo=E('img','p-logo');logo.src=base+'lwtc-logo.png';logo.alt='';logo.decoding='sync';logo.loading='eager';
    var box=E('div','p-office');
    A(box,E('b',null,o.name||OFFICE_DEFAULT.name),E('span',null,[o.address1,o.address2].filter(Boolean).join(', ')),E('span',null,[o.phone,o.hours].filter(Boolean).join('  ·  ')));
    A(head,logo,box);A(f,head);
    var rule=E('div','p-rule');for(var i=0;i<4;i++)rule.appendChild(E('i'));A(f,rule);
    return f;
  }
  function footer(office,note,pageText){
    var f=E('div','p-foot');
    A(f,E('span',null,'Lorenzo Walker Technical College  ·  '+((office&&office.name)||OFFICE_DEFAULT.name)),E('span',null,note||''),E('span','p-pg',pageText||''));
    return f;
  }
  function cell(label,value){var c=E('div','p-cell');A(c,E('span','p-lab',label),E('span','p-val',value||''));return c}

  /* ---------- the content, as a list of blocks ----------
     Each block is { el, keep (stay on the same page as the next block), wrap (consecutive blocks with the same wrap
     share one container on a page, e.g. the bordered table of statements) }. */
  var WRAPS={qa:function(){return E('div','p-qa')},ack:function(){return E('div','p-ack')}};
  function blocks(v,meta){
    var cfg=meta.config||{title:'Form',fields:{},features:{},statements:[]},F=cfg.fields||{},office=meta.office||OFFICE_DEFAULT,B=[];
    var add=function(el,keep,wrap){B.push({el:el,keep:!!keep,wrap:wrap||''})};
    var top=E('div','p-intro-block');A(top,header(office),E('h1','p-title',cfg.title||'Form'));if(cfg.subtitle)A(top,E('p','p-sub',cfg.subtitle));
    add(top,true);
    add(heading(1,'Student information','o',''),true);
    var info=E('div'),r1=E('div','p-row r1'),r2=E('div','p-row r2');
    A(r1,cell((F.studentName&&F.studentName.label)||'Full legal name',v.studentName),cell((F.studentId&&F.studentId.label)||'Student ID #',v.studentId));
    A(r2,cell((F.phone&&F.phone.label)||'Phone number',v.phone),cell((F.email&&F.email.label)||'Email address',v.email));
    A(info,r1,r2);add(info);
    var n=2,qa=(v.customAnswers||[]).filter(function(x){return x&&x.label});
    if(qa.length){
      add(heading(n++,'Answers','gr',' tr'),true);
      qa.forEach(function(x){var r=E('div','p-qr2');A(r,E('div','p-q',x.label),E('div','p-a',Array.isArray(x.value)?x.value.join(', '):String(x.value==null?'':x.value)));add(r,false,'qa')});
    }
    var docs=(v.documents||[]).filter(Boolean);
    if(docs.length){
      add(heading(n++,'Supporting documents uploaded','go',' br'),true);
      var ul=E('ul','p-docs');docs.forEach(function(d){var li=E('li');A(li,E('b',null,d.label||'Document'),document.createTextNode(' — '+(d.name||'file')+(d.size?' ('+human(d.size)+')':'')));A(ul,li)});add(ul);
    }
    var stm=(v.agreed&&v.agreed.length)?v.agreed:[];
    if(stm.length){
      add(heading(n++,'Acknowledgement','bl',' tl'),true);
      stm.forEach(function(text,i){
        var row=E('div','p-ar '+HUES[i%4]),tx=E('div','p-at'),sp=E('span');sp.appendChild(window.LWTCForm&&window.LWTCForm.richInline?window.LWTCForm.richInline(text):document.createTextNode(text));tx.appendChild(sp);
        var ini=E('div','p-ai');A(ini,E('small',null,'Initials'),E('b',null,(v.initials||[])[i]||''));A(row,E('div','p-an',String(i+1)),tx,ini);add(row,false,'ack');
      });
    }
    // the signature area always stays together, with the sentence above it
    var sig=E('div','p-sigblock');
    A(sig,E('p','p-agree',cfg.signatureText||'By signing below, I confirm that the information I provided is accurate.'));
    var s1=E('div','p-sig'),sc1=E('div','p-sc'),sc2=E('div','p-sc');
    A(sc1,E('div','p-sv sig',v.signature||''),E('span','p-sl','Student signature'));A(sc2,E('div','p-sv',fmtDate(v.signatureDate)),E('span','p-sl','Date'));A(s1,sc1,sc2);A(sig,s1);
    var s2=E('div','p-sig one'),sc3=E('div','p-sc');A(sc3,E('div','p-sv',v.printedName||''),E('span','p-sl','Printed name'));A(s2,sc3);A(sig,s2);
    if(v.under18){
      var s3=E('div','p-sig'),g1=E('div','p-sc'),g2=E('div','p-sc');
      A(g1,E('div','p-sv sig',v.guardianSignature||''),E('span','p-sl','Parent / guardian signature'));A(g2,E('div','p-sv',fmtDate(v.guardianDate)),E('span','p-sl','Date'));A(s3,g1,g2);A(sig,s3);
    }
    add(sig);
    return {list:B,office:office,note:meta.note||''};
  }

  /* ---------- cut the blocks into pages ---------- */
  function newPage(sheet,doc){
    var p=E('section','pp'),body=E('div','p-body');A(p,body,footer(doc.office,doc.note,''));A(sheet,p);return body;
  }
  function overflows(body){return body.scrollHeight>body.clientHeight+1}
  function place(body,b){
    if(b.wrap){
      var lastEl=body.lastElementChild;
      if(!lastEl||lastEl.dataset.wrap!==b.wrap){lastEl=WRAPS[b.wrap]();lastEl.dataset.wrap=b.wrap;body.appendChild(lastEl)}
      lastEl.appendChild(b.el);
    }else body.appendChild(b.el);
  }
  function unplace(b){var p=b.el.parentNode;if(!p)return;p.removeChild(b.el);if(b.wrap&&!p.children.length&&p.parentNode)p.parentNode.removeChild(p)}
  function paginate(){
    if(!last)return;
    var r=root(),doc=last;r.textContent='';
    // lay out off-screen (it is hidden on screen) so sizes can be measured
    var shown=getComputedStyle(r).display==='none';
    if(shown){r.style.cssText='display:block;position:absolute;left:-10000px;top:0;visibility:hidden'}
    var sheet=E('div','sheet gen');r.appendChild(sheet);
    var body=newPage(sheet,doc),onPage=[];
    for(var i=0;i<doc.list.length;i++){
      var b=doc.list[i];place(body,b);onPage.push(b);
      if(!overflows(body)||onPage.length===1)continue;
      // b doesn't fit: move it to a new page, with any blocks just before it that must stay with it
      var move=[b];unplace(b);onPage.pop();
      while(onPage.length>1&&onPage[onPage.length-1].keep){var k=onPage.pop();unplace(k);move.unshift(k)}
      body=newPage(sheet,doc);onPage=[];
      move.forEach(function(m){place(body,m);onPage.push(m)});
    }
    var pages=sheet.querySelectorAll('.pp');
    [].forEach.call(pages,function(p,n){p.querySelector('.p-pg').textContent='Page '+(n+1)+' of '+pages.length});
    if(shown)r.style.cssText='';
  }

  /* ---------- fill, print ---------- */
  function fill(v,meta){last=blocks(v||{},meta||{});paginate()}
  function loadFonts(){
    var faces=['400 12pt "Alfa Slab One"','400 10pt "Source Sans 3"','italic 400 10pt "Source Sans 3"','600 10pt "Source Sans 3"','italic 600 10pt "Source Sans 3"','700 10pt "Source Sans 3"'];
    if(!(document.fonts&&document.fonts.load))return Promise.resolve();
    return Promise.all(faces.map(function(f){return document.fonts.load(f)})).then(function(){},function(){});
  }
  function imagesReady(){
    var jobs=[].map.call(root().querySelectorAll('img'),function(img){return (img.decode?img.decode():Promise.resolve()).then(function(){},function(){})});
    var limit=new Promise(function(done){setTimeout(done,5000)});
    return Promise.race([Promise.all(jobs),limit]);
  }
  function doPrint(v,meta){
    meta=meta||{};
    var prev=document.title;if(meta.title)document.title=meta.title;
    var done=function(){document.title=prev;document.body.classList.remove('print-sheet');window.removeEventListener('afterprint',done)};
    window.addEventListener('afterprint',done);
    return loadFonts().then(function(){fill(v,meta);return imagesReady()}).then(function(){paginate();document.body.classList.add('print-sheet');window.print()});
  }
  // If a page prints the sheet itself (Ctrl+P after fill), lay the pages out again with the fonts as they are now.
  window.addEventListener('beforeprint',function(){if(last&&document.body.classList.contains('print-sheet'))paginate()});
  window.LWTCSheet={
    fill:fill,fillGeneric:fill,fit:paginate,paginate:paginate,fmtDate:fmtDate,
    print:doPrint,printGeneric:doPrint
  };
})();
