/* Scoped interactive explanation panel. */
(function(){
  const fullscreenButton=document.getElementById("howVideoFullscreen"),videoFrame=document.getElementById("howVideoPlayer");
  const videoContainer=videoFrame&&videoFrame.closest(".video-embed");
  if(fullscreenButton&&videoFrame&&videoContainer){
    window.CasaPublicVideoFullscreen.bind(
      fullscreenButton,
      videoContainer,
      window.CASA_UI_COPY.video.fullscreen,
      "https://www.youtube.com/shorts/hgcJ1k7lFkE"
    );
  }
  const copy=window.CASA_UI_COPY.publicPages.howItWorks;
  const explanations={
    escala:[copy.editorial.h3CompraEmEscala,copy.economyDetails.escala],
    coletivas:[copy.editorial.h3ComprasColetivas,copy.economyDetails.coletivas],
    producao:[copy.editorial.h3ProducaoPlanejada,copy.economyDetails.producao],
    chapas:[copy.editorial.h3AproveitamentoDeMaterial,copy.economyDetails.chapas],
    engenharia:[copy.editorial.h3EngenhariaJaEstudada,copy.economyDetails.engenharia],
    retrabalho:[copy.editorial.h3MenosRetrabalho,copy.economyDetails.retrabalho]
  };
  const grid=document.querySelector('.economy-grid'),panel=document.getElementById('economyDetail');if(!grid||!panel)return;
  const cards=Array.from(grid.querySelectorAll('[data-economy]'));let active=null;
  function place(){if(!active)return;const i=cards.findIndex(c=>c.dataset.economy===active),cols=Math.max(1,getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length);cards[Math.min(cards.length-1,Math.ceil((i+1)/cols)*cols-1)].after(panel);}
  cards.forEach(card=>card.addEventListener('click',()=>{const key=card.dataset.economy;active=active===key?null:key;cards.forEach(c=>c.setAttribute('aria-expanded',String(c.dataset.economy===active)));if(!active){panel.hidden=true;return;}const [title,description]=explanations[active];panel.replaceChildren();const heading=document.createElement('h3');heading.textContent=title;const p=document.createElement('p');p.textContent=description;panel.append(heading,p);panel.hidden=false;place();}));
  let raf=0;window.addEventListener('resize',()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(place);});
})();
