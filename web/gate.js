// بوابة موقع Firebase (ديسمبر 2026): الرابط الأساسي للمنصة صار على GitHub Pages، وموقع Firebase احتياطي.
// من يفتح رابط Firebase يُحوَّل إلى الأساسي بالصفحة نفسها، قبل تحميل المنصة (توفيراً لحصة التنزيل اليومية)،
// وتُنقل مسوداته مرة واحدة. فإن تعذّر الأساسي خلال ٥ ثوانٍ، أو فُتح الرابط بـ ?stay=1، عملت المنصة من Firebase.
// يُحقن في index.html عند البناء (vite.config.js) لنسخة Firebase وحدها.
export const gateScript = (app) => `<script>/* smart-ai-gate */(function(){
var P="https://magdyaqel.github.io/SMART-Ai/",D="smart-ai:draft:",M="smart-ai:moved",done=false,stay=/[?&]stay=1/.test(location.search);
function start(){var s=document.createElement("script");s.type="module";s.crossOrigin="";s.src=${JSON.stringify(app)};document.head.appendChild(s)}
try{if(stay)sessionStorage.setItem("stay","1");stay=stay||sessionStorage.getItem("stay")==="1"}catch(e){}
if(stay||!/^smart-ai-training\\.(web\\.app|firebaseapp\\.com)$/.test(location.hostname))return start();
function leave(){var h=location.hash||"",x="";
try{if(!localStorage.getItem(M)){var o={},n=0;for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k.indexOf(D)===0){var v=localStorage.getItem(k);n+=v.length;if(n<150000)o[k]=v}}
if(Object.keys(o).length)x="#~drafts="+encodeURIComponent(JSON.stringify(o))+"&to="+encodeURIComponent(h);localStorage.setItem(M,"1")}}catch(e){}
location.replace(P+(x||h))}
function go(ok){if(done)return;done=true;ok?leave():start()}
setTimeout(function(){go(false)},5000);
fetch(P+"manifest.webmanifest",{cache:"no-store"}).then(function(r){go(r.ok)},function(){go(false)})
})()</script>`;

export const firebaseGate = () => ({
  name: "firebase-gate",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler(html, ctx) {
      if (!ctx.bundle || process.env.PAGES_BUILD) return html;
      const m = html.match(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/);
      if (!m) throw new Error("firebase-gate: لم يُعثر على ملف المنصة في index.html");
      return html.replace(/\s*<link rel="modulepreload"[^>]*>/g, "").replace(m[0], gateScript(m[1]));
    },
  },
});
