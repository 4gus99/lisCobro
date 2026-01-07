const API = 'http://localhost:3000/api/clientes';

const form = document.getElementById('formCliente');
const lista = document.getElementById('listaClientes');
const nombreInput = document.getElementById('nombre');
const telefonoInput = document.getElementById('telefono');

async function cargarClientes() {
  const res = await fetch(API);
  const clientes = await res.json();

  lista.innerHTML = '';

  clientes.forEach(c => {
    const li = document.createElement('li');
    li.textContent = `${c.nombre} (${c.telefono ?? 'sin tel'})`;
    lista.appendChild(li);
  });
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();

  const nombre = nombreInput.value.trim();
  const telefono = telefonoInput.value.trim();

  if (!nombre) return;

  await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nombre, telefono })
  });

  nombreInput.value = '';
  telefonoInput.value = '';

  cargarClientes();
});

cargarClientes();
