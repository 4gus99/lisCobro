// frontend/productos.js
// Productos - panel Base44/LisCobro
// NO usa DOMContentLoaded
// Se inicializa llamando window.initProductos()

(function () {
  let __initedProductos = false;

  const API = 'http://localhost:3000/api';

  window.initProductos = async function initProductos() {
    if (__initedProductos) return;
    __initedProductos = true;

    const $ = (id) => document.getElementById(id);

    let productos = [];
    let categoriaActual = 'todas';
    let editandoId = null;

    function money(n) {
      const num = Number(n || 0);
      return num.toLocaleString('es-AR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
    }

    function escapeHtml(s) {
      return String(s || '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
    }

    async function fetchJSON(url, options = {}) {
      const res = await fetch(url, options);
      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');

      const body = isJson
        ? await res.json().catch(() => ({}))
        : await res.text().catch(() => '');

      if (!res.ok) {
        const msg =
          body?.error ||
          body?.message ||
          (typeof body === 'string' ? body : '') ||
          `HTTP ${res.status}`;
        throw new Error(msg);
      }

      return body;
    }

    function getMsgEl() {
      return $('productoMsg');
    }

    function setProductoMsg(text = '', type = 'info') {
      const el = getMsgEl();
      if (!el) return;

      el.textContent = text;
      el.className = `notice ${type}`.trim();
      el.style.display = text ? 'block' : 'none';
    }

    function closeDlgProducto() {
      const dlg = $('dlgProducto');
      if (dlg && typeof dlg.close === 'function') dlg.close();
    }

    function openDlgProducto() {
      const dlg = $('dlgProducto');
      if (dlg && typeof dlg.showModal === 'function') dlg.showModal();
    }

    function resetProductoForm() {
      editandoId = null;

      if ($('dlgProductoTitulo')) $('dlgProductoTitulo').textContent = 'Nuevo producto';
      if ($('prodNombre')) $('prodNombre').value = '';
      if ($('prodCategoria')) $('prodCategoria').value = '';
      if ($('prodPrecio')) $('prodPrecio').value = '';
      if ($('prodStock')) $('prodStock').value = '';
      if ($('prodImagen')) $('prodImagen').value = '';
      if ($('prodNotas')) $('prodNotas').value = '';

      setProductoMsg('', 'info');
    }

    function getImageUrl(p) {
      const raw =
        p?.imagen_url ??
        p?.image_url ??
        p?.foto_url ??
        p?.imagen ??
        p?.image ??
        p?.imagen_path ??
        p?.image_path ??
        '';

      const url = String(raw || '').trim();
      if (!url) return '';

      if (url.startsWith('http://') || url.startsWith('https://')) return url;
      if (url.startsWith('/')) return url;
      return `/${url}`;
    }

    function getCategorias() {
      const set = new Set();

      for (const p of productos) {
        const cat = String(p?.categoria || '').trim();
        if (cat) set.add(cat);
      }

      return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
    }

    function renderCategoriaSelect() {
      const sel = $('productosCategoria');
      if (!sel) return;

      const actual = categoriaActual || 'todas';
      const cats = getCategorias();

      sel.innerHTML = `<option value="todas">Todas las categorías</option>`;

      for (const cat of cats) {
        const opt = document.createElement('option');
        opt.value = cat;
        opt.textContent = cat;
        sel.appendChild(opt);
      }

      sel.value = cats.includes(actual) ? actual : 'todas';
    }

    function productoMatch(p, q, cat) {
      const nombre = String(p?.nombre || '').toLowerCase();
      const categoria = String(p?.categoria || '').trim();
      const activo = p?.activo !== false;

      const okSearch = !q || nombre.includes(q);
      const okCat = cat === 'todas' || categoria === cat;

      return activo && okSearch && okCat;
    }

    function renderCount(mostrando, total) {
      const el = $('productosCount');
      if (!el) return;

      if (total === 0) {
        el.textContent = 'No hay productos cargados.';
        return;
      }

      const q = String($('productosBuscar')?.value || '').trim();
      const cat = String($('productosCategoria')?.value || 'todas');

      const filtrando = !!q || cat !== 'todas';
      el.textContent = filtrando
        ? `Mostrando ${mostrando} de ${total} productos`
        : `${total} productos cargados`;
    }

    function renderProductos() {
      const grid = $('productosGridPanel');
      const empty = $('productosEmptyState');
      if (!grid || !empty) return;

      const q = String($('productosBuscar')?.value || '').trim().toLowerCase();
      const cat = String($('productosCategoria')?.value || 'todas');

      const list = productos.filter((p) => productoMatch(p, q, cat));

      renderCount(list.length, productos.length);

      if (list.length === 0) {
        grid.innerHTML = '';
        grid.style.display = 'none';
        empty.style.display = 'flex';
        return;
      }

      empty.style.display = 'none';
      grid.style.display = 'grid';

      grid.innerHTML = list.map((p) => {
        const img = getImageUrl(p);
        const nombre = escapeHtml(p.nombre || 'Producto');
        const categoria = escapeHtml(p.categoria || 'Sin categoría');
        const precio = money(p.precio || 0);
        const stock = escapeHtml(p.stock ?? 0);
        const id = escapeHtml(String(p.id));

        const badgeColor = categoria.toLowerCase().includes('tela')
          ? 'productosBadge telas'
          : categoria.toLowerCase().includes('hilo')
          ? 'productosBadge hilos'
          : categoria.toLowerCase().includes('cinta')
          ? 'productosBadge cintas'
          : categoria.toLowerCase().includes('elástico') || categoria.toLowerCase().includes('elastico')
          ? 'productosBadge elasticos'
          : categoria.toLowerCase().includes('cierre')
          ? 'productosBadge cierres'
          : 'productosBadge';

        return `
          <article class="productosCard" data-id="${id}">
            <div class="productosCardMedia">
              ${
                img
                  ? `<img src="${escapeHtml(img)}" alt="${nombre}" class="productosCardImg">`
                  : `<div class="productosCardPlaceholder">⬡</div>`
              }
            </div>

            <div class="productosCardBody">
              <div class="productosCardTop">
                <div class="productosCardTitle">${nombre}</div>

                <div class="productosCardActions">
                  <button class="productosIconBtn" data-action="edit" data-id="${id}" type="button" title="Editar">✎</button>
                  <button class="productosIconBtn danger" data-action="delete" data-id="${id}" type="button" title="Eliminar">🗑</button>
                </div>
              </div>

              <div class="${badgeColor}">${categoria}</div>

              <div class="productosCardBottom">
                <div class="productosCardPrice">$${precio}</div>
                <div class="productosCardStock">Stock: ${stock}</div>
              </div>
            </div>
          </article>
        `;
      }).join('');
    }

    async function cargarProductos() {
      productos = await fetchJSON(`${API}/productos`);
      if (!Array.isArray(productos)) productos = [];
      renderCategoriaSelect();
      renderProductos();
    }

    function fillFormFromProducto(p) {
      editandoId = Number(p.id);

      if ($('dlgProductoTitulo')) $('dlgProductoTitulo').textContent = 'Editar producto';
      if ($('prodNombre')) $('prodNombre').value = p.nombre || '';
      if ($('prodCategoria')) $('prodCategoria').value = p.categoria || '';
      if ($('prodPrecio')) $('prodPrecio').value = p.precio ?? '';
      if ($('prodStock')) $('prodStock').value = p.stock ?? '';
      if ($('prodImagen')) $('prodImagen').value =
        p.imagen_url ?? p.image_url ?? p.foto_url ?? p.imagen ?? p.image ?? p.imagen_path ?? p.image_path ?? '';
      if ($('prodNotas')) $('prodNotas').value = p.notas || '';

      setProductoMsg('', 'info');
      openDlgProducto();
    }

    function getFormPayload() {
      const nombre = String($('prodNombre')?.value || '').trim();
      const categoria = String($('prodCategoria')?.value || '').trim();
      const precio = Number($('prodPrecio')?.value || 0);
      const stock = Number($('prodStock')?.value || 0);
      const imagen = String($('prodImagen')?.value || '').trim();
      const notas = String($('prodNotas')?.value || '').trim();

      if (!nombre) throw new Error('El nombre es obligatorio.');
      if (!categoria) throw new Error('La categoría es obligatoria.');
      if (!isFinite(precio) || precio < 0) throw new Error('El precio es inválido.');
      if (!isFinite(stock) || stock < 0) throw new Error('El stock es inválido.');

      return {
        nombre,
        categoria,
        precio,
        stock,
        imagen_url: imagen || null,
        notas: notas || null
      };
    }

    async function crearProducto(payload) {
      return fetchJSON(`${API}/productos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }

    async function actualizarProducto(id, payload) {
      try {
        return await fetchJSON(`${API}/productos/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      } catch (_) {
        return fetchJSON(`${API}/productos/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      }
    }

    async function eliminarProducto(id) {
      return fetchJSON(`${API}/productos/${id}`, {
        method: 'DELETE'
      });
    }

    async function guardarProducto() {
      try {
        setProductoMsg('', 'info');
        const payload = getFormPayload();

        if (editandoId) {
          await actualizarProducto(editandoId, payload);
          setProductoMsg('Producto actualizado.', 'ok');
        } else {
          await crearProducto(payload);
          setProductoMsg('Producto creado.', 'ok');
        }

        await cargarProductos();

        setTimeout(() => {
          closeDlgProducto();
          resetProductoForm();
        }, 400);
      } catch (e) {
        setProductoMsg(e.message || 'No se pudo guardar el producto.', 'error');
      }
    }

    async function handleDelete(id) {
      const p = productos.find((x) => Number(x.id) === Number(id));
      if (!p) return;

      const ok = confirm(`¿Eliminar "${p.nombre}"?`);
      if (!ok) return;

      try {
        await eliminarProducto(id);
        await cargarProductos();
      } catch (e) {
        alert(e.message || 'No se pudo eliminar el producto.');
      }
    }

    function bindUI() {
      $('btnNuevoProducto')?.addEventListener('click', () => {
        resetProductoForm();
        openDlgProducto();
      });

      $('btnCerrarProductoDlg')?.addEventListener('click', () => {
        closeDlgProducto();
        resetProductoForm();
      });

      $('btnCancelarProducto')?.addEventListener('click', () => {
        closeDlgProducto();
        resetProductoForm();
      });

      $('btnGuardarProducto')?.addEventListener('click', guardarProducto);

      $('productosBuscar')?.addEventListener('input', renderProductos);

      $('productosCategoria')?.addEventListener('change', () => {
        categoriaActual = String($('productosCategoria')?.value || 'todas');
        renderProductos();
      });

      $('productosGridPanel')?.addEventListener('click', (e) => {
        const btn = e.target?.closest?.('[data-action]');
        if (!btn) return;

        const action = btn.dataset.action;
        const id = Number(btn.dataset.id || 0);
        if (!id) return;

        if (action === 'edit') {
          const p = productos.find((x) => Number(x.id) === id);
          if (!p) return;
          fillFormFromProducto(p);
          return;
        }

        if (action === 'delete') {
          handleDelete(id);
        }
      });
    }

    bindUI();

    try {
      await cargarProductos();
    } catch (e) {
      console.error(e);
      const grid = $('productosGridPanel');
      const empty = $('productosEmptyState');
      const count = $('productosCount');

      if (count) count.textContent = 'No se pudieron cargar los productos.';
      if (grid) grid.style.display = 'none';
      if (empty) {
        empty.style.display = 'flex';
        empty.textContent = `Error cargando productos: ${e.message}`;
      }
    }
  };
})();