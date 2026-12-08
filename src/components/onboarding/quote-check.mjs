let loading;
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!loading) loading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => { loading = undefined; script.remove(); reject(new Error("load")); };
    document.head.appendChild(script);
  });
  return loading;
}

export function createQuoteCheck({createElement: el, Fragment, useRef, useState, useEffect}, sitekey) {
return function QuoteCheck({token}) {
  const box = useRef(null);
  const [failed, setFailed] = useState(false), [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true, widget, api;
    token.current = "";
    const fail = () => { if (active) { token.current = ""; setFailed(true); } };
    if (!sitekey) { fail(); return; }
    loadTurnstile().then(provider => {
      if (!active) return;
      api = provider;
      widget = api.render(box.current, { sitekey, action: "quote", appearance: "interaction-only",
        callback: value => { if (active) { token.current = value; setFailed(false); } },
        "expired-callback": () => { if (active) token.current = ""; },
        "error-callback": fail,
      });
    }).catch(fail);
    return () => { active = false; token.current = ""; if (widget != null) api.remove(widget); };
  }, [attempt, token]);
  return el(Fragment, null, el("div", { ref: box }), failed && el("p", {role:"status"},
    "Vérification indisponible. ", el("button", {type:"button", onClick:() => { setFailed(false); retry(n => n + 1); }}, "Réessayer"),
    " ou ", el("a", {href:"/contact/"}, "nous contacter"), "."));
};
}
