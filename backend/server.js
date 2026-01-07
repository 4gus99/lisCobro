const express = require('express');
const cors = require('cors');

const path = require('path');



// Importar base de datos (esto también crea tablas al iniciar)
require('./database');

const app = express();

app.use(cors());
app.use(express.json());

// Servir archivos del frontend
app.use(express.static(path.join(__dirname, '..', 'frontend')));

// Rutas
const clientesRoutes = require('./routes/clientes');
const ventasRoutes = require('./routes/ventas');
const productosRoutes = require('./routes/productos');
const cajaRoutes = require('./routes/caja');


app.use('/api/clientes', clientesRoutes);
app.use('/api/ventas', ventasRoutes);
app.use('/api/productos', productosRoutes);
app.use('/api/caja', cajaRoutes);


// Health check
app.get('/', (req, res) => {
  res.send('✅ Backend Sedería funcionando');
});

const PORT = 3000;

app.listen(PORT, () => {
  console.log(`✅ Servidor escuchando en http://localhost:${PORT}`);
});
