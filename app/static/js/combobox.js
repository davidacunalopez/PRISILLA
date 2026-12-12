/* Selector con búsqueda: se escribe y aparecen las sugerencias (sin importar tildes ni mayúsculas).
 *
 *   const cb = Combobox.crear(contenedor, {
 *     items: [{value, label, detail, busqueda}],   // `busqueda` es opcional; por defecto label + detail
 *     placeholder: 'Escriba para buscar…',
 *     alElegir: item => { ... },                   // item === null cuando se limpia
 *   });
 *   cb.elegir(value) · cb.limpiar() · cb.agregar(item) · cb.valor()
 *
 * El contenedor debe tener un <input data-cb-input> y un <ul data-cb-lista hidden>.
 */
(function (global) {
  const normalizar = t => (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const MAX_VISIBLES = 60;

  function crear(raiz, opciones) {
    const entrada = raiz.querySelector('[data-cb-input]');
    const lista = raiz.querySelector('[data-cb-lista]');
    let items = (opciones.items || []).slice();
    let elegido = null;
    let visibles = [];
    let activo = -1;

    entrada.setAttribute('role', 'combobox');
    entrada.setAttribute('aria-autocomplete', 'list');
    entrada.setAttribute('aria-expanded', 'false');
    entrada.autocomplete = 'off';
    if (opciones.placeholder) entrada.placeholder = opciones.placeholder;
    lista.setAttribute('role', 'listbox');

    const indice = it => normalizar(it.busqueda || (it.label + ' ' + (it.detail || '')));

    function abrir() { lista.hidden = false; entrada.setAttribute('aria-expanded', 'true'); }
    function cerrar() { lista.hidden = true; entrada.setAttribute('aria-expanded', 'false'); activo = -1; }

    function pintar() {
      const termino = normalizar(entrada.value).trim();
      const palabras = termino ? termino.split(/\s+/) : [];
      visibles = items.filter(it => palabras.every(p => indice(it).includes(p)));
      lista.replaceChildren();
      if (!visibles.length) {
        const vacio = document.createElement('li');
        vacio.className = 'px-3.5 py-3 text-sm text-soft';
        vacio.textContent = opciones.sinResultados || 'Ninguna coincidencia.';
        lista.appendChild(vacio);
        return;
      }
      visibles.slice(0, MAX_VISIBLES).forEach((it, i) => {
        const li = document.createElement('li');
        li.setAttribute('role', 'option');
        li.dataset.i = i;
        li.className = 'flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-sm text-ink';
        const izq = document.createElement('span');
        izq.className = 'min-w-0 truncate';
        izq.textContent = it.label;
        li.appendChild(izq);
        if (it.detail) {
          const der = document.createElement('span');
          der.className = 'shrink-0 text-xs font-semibold text-soft';
          der.textContent = it.detail;
          li.appendChild(der);
        }
        li.addEventListener('mousedown', ev => { ev.preventDefault(); elegirItem(it); });
        lista.appendChild(li);
      });
      if (visibles.length > MAX_VISIBLES) {
        const mas = document.createElement('li');
        mas.className = 'px-3.5 py-2 text-xs text-soft';
        mas.textContent = 'Y ' + (visibles.length - MAX_VISIBLES) + ' más: escriba para acotar.';
        lista.appendChild(mas);
      }
      marcarActivo(termino ? 0 : -1);
    }

    function marcarActivo(n) {
      const opts = lista.querySelectorAll('[role=option]');
      if (!opts.length) { activo = -1; return; }
      activo = Math.max(-1, Math.min(n, opts.length - 1));
      opts.forEach((o, i) => {
        const on = i === activo;
        o.classList.toggle('bg-primary/10', on);
        if (on) o.scrollIntoView({block: 'nearest'});
      });
    }

    function elegirItem(it) {
      elegido = it;
      entrada.value = it ? it.label : '';
      cerrar();
      if (opciones.alElegir) opciones.alElegir(it);
    }

    entrada.addEventListener('focus', () => { entrada.select(); pintar(); abrir(); });
    entrada.addEventListener('input', () => {
      if (elegido) { elegido = null; if (opciones.alElegir) opciones.alElegir(null); }
      pintar(); abrir();
    });
    entrada.addEventListener('keydown', ev => {
      if (ev.key === 'ArrowDown') { ev.preventDefault(); if (lista.hidden) { pintar(); abrir(); } marcarActivo(activo + 1); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); marcarActivo(activo - 1); }
      else if (ev.key === 'Enter') {
        if (!lista.hidden && activo >= 0 && visibles[activo]) { ev.preventDefault(); elegirItem(visibles[activo]); }
        else if (!lista.hidden && visibles.length === 1) { ev.preventDefault(); elegirItem(visibles[0]); }
      }
      else if (ev.key === 'Escape') { cerrar(); }
    });
    entrada.addEventListener('blur', () => {
      setTimeout(() => {
        cerrar();
        if (elegido) entrada.value = elegido.label;
        else if (!entrada.value.trim()) entrada.value = '';
      }, 120);
    });

    return {
      elegir(valor) {
        const it = items.find(x => String(x.value) === String(valor));
        if (it) elegirItem(it); else { elegido = null; entrada.value = ''; }
        return it || null;
      },
      limpiar() { elegido = null; entrada.value = ''; if (opciones.alElegir) opciones.alElegir(null); },
      agregar(it) { items = items.filter(x => String(x.value) !== String(it.value)); items.push(it); },
      valor() { return elegido ? elegido.value : ''; },
      item() { return elegido; },
      foco() { entrada.focus(); },
    };
  }

  global.Combobox = { crear, normalizar };
})(window);
