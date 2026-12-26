// Lista para tildar de las guías: recuerda los tildes en este celular y arma el mensaje de WhatsApp con lo que ya está y lo que falta.
// Sin este archivo la lista se tilda igual y el botón manda la lista entera.
document.querySelectorAll(".g-lista").forEach((lista) => {
  const clave = `guia:${lista.dataset.guia}`, cajas = [...lista.querySelectorAll("input")], total = cajas.length;
  const cuenta = lista.querySelector(".g-cuenta"), wa = lista.querySelector(".btn-wa"), borrar = lista.querySelector(".g-borrar"), entera = wa.href;
  const texto = (c) => c.nextElementSibling.textContent;
  const guardar = () => { try { localStorage.setItem(clave, JSON.stringify(cajas.filter((c) => c.checked).map(texto))); } catch { /* sin permiso para guardar: sigue andando */ } };
  // Se guardan los textos, no los números: si la lista cambia, cada tilde queda en lo suyo.
  try { const l = JSON.parse(localStorage.getItem(clave) || "[]"); cajas.forEach((c) => { c.checked = l.includes(texto(c)); }); } catch { /* nada guardado */ }
  const mostrar = () => {
    const si = cajas.filter((c) => c.checked), no = cajas.filter((c) => !c.checked);
    cuenta.textContent = !si.length ? `${total} cosas` : no.length ? `${si.length} de ${total}` : "Está todo";
    borrar.hidden = !si.length;
    wa.textContent = si.length && no.length ? "Mandar lo que falta" : "Mandar por WhatsApp";
    wa.href = !si.length ? entera : `https://wa.me/?text=${encodeURIComponent([`*${lista.dataset.mensaje}*`, "", ...(no.length ? ["*Falta*", ...no.map((c) => `▫️ ${texto(c)}`), ""] : []), "*Ya está*", ...si.map((c) => `✅ ${texto(c)}`), "", lista.dataset.url].join("\n"))}`;
  };
  lista.addEventListener("change", () => { guardar(); mostrar(); });
  borrar.addEventListener("click", () => { cajas.forEach((c) => { c.checked = false; }); guardar(); mostrar(); cajas[0].focus(); });
  mostrar();
});
