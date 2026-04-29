const express = require('express');
const bodyParser = require('body-parser');
const path = require('path');
const { MongoClient, ObjectId } = require('mongodb');

const app = express();
const port = 3000;
const publicDir = path.join(__dirname, 'public');

// Middleware
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(publicDir));

// Conexión local por defecto al replica set RP
const url =
    process.env.MONGODB_URI ||
    'mongodb://127.0.0.1:27017,127.0.0.1:27018,127.0.0.1:27019/formulario?replicaSet=RP';
const client = new MongoClient(url, {
    serverSelectionTimeoutMS: 30000,
    socketTimeoutMS: 45000,
});
const dbName = 'formulario';

function calcularEdad(fechaIso) {
    if (!fechaIso) return 0;
    const birth = new Date(`${fechaIso}T12:00:00`);
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age -= 1;
    return Math.max(0, age);
}

function buildUsuarioPayload(input) {
    const fn = String(input.fecha_nacimiento || '').trim();
    const fe = String(input.fecha_expedicion_documento || '').trim();

    return {
        nombre: String(input.nombre || '').trim(),
        email: String(input.email || '').trim(),
        telefono: String(input.telefono || '').trim(),
        tipoIdentificacion: String(input.tipo_identificacion || '').trim(),
        numeroIdentificacion: String(input.numero_identificacion || '').trim(),
        direccion: String(input.direccion || '').trim(),
        fechaNacimiento: new Date(`${fn}T12:00:00`),
        fechaExpedicionDocumento: new Date(`${fe}T12:00:00`),
        edad: calcularEdad(fn),
    };
}

function payloadValido(usuario) {
    const stringsObligatorios = [
        usuario.nombre,
        usuario.email,
        usuario.telefono,
        usuario.tipoIdentificacion,
        usuario.numeroIdentificacion,
        usuario.direccion,
    ];
    if (stringsObligatorios.some((v) => !v)) return false;
    if (Number.isNaN(usuario.fechaNacimiento.getTime())) return false;
    if (Number.isNaN(usuario.fechaExpedicionDocumento.getTime())) return false;
    return true;
}

async function getMongoRuntimeStatus() {
    const admin = client.db('admin');
    const hello = await admin.command({ hello: 1 });
    const activeHost = hello.primary || hello.me || '';
    const activePort = activeHost.includes(':') ? activeHost.split(':').pop() : null;

    return {
        setName: hello.setName || null,
        isWritablePrimary: Boolean(hello.isWritablePrimary),
        activeHost: activeHost || null,
        activePort,
    };
}

async function connectDB() {
    try {
        await client.connect();
        console.log('Conectado a MongoDB replica set local (RP)');
        try {
            const status = await getMongoRuntimeStatus();
            console.log(`Mongo activo: ${status.activeHost || 'desconocido'}`);
        } catch (_statusError) {
            console.log('No fue posible determinar el host activo al iniciar.');
        }
        // Crear collection con validator si no existe
        const db = client.db(dbName);
        const collectionName = 'usuarios';
        const existing = await db.listCollections({ name: collectionName }).toArray();
        
        if (!existing.length) {
            await db.createCollection(collectionName, {
                validator: {
                    $jsonSchema: {
                        bsonType: 'object',
                        required: [
                            'nombre',
                            'email',
                            'telefono',
                            'tipoIdentificacion',
                            'numeroIdentificacion',
                            'direccion',
                            'fechaNacimiento',
                            'fechaExpedicionDocumento',
                            'edad',
                        ],
                        properties: {
                            nombre: { bsonType: 'string', minLength: 1 },
                            email: {
                                bsonType: 'string',
                                pattern: '^.+@.+\\..+$',
                            },
                            telefono: { bsonType: 'string', minLength: 5 },
                            tipoIdentificacion: { bsonType: 'string', minLength: 1 },
                            numeroIdentificacion: { bsonType: 'string', minLength: 1 },
                            direccion: { bsonType: 'string', minLength: 1 },
                            fechaNacimiento: { bsonType: 'date' },
                            fechaExpedicionDocumento: { bsonType: 'date' },
                            edad: { bsonType: 'int', minimum: 0 },
                        },
                    },
                },
            });
            console.log('Colección usuarios creada con validación.');
        }
    } catch (err) {
        console.error('Error conectando a MongoDB:', err.message);
        console.error('Verifica: 1) Nodos levantados 2) rs.initiate ejecutado 3) URI MONGODB_URI');
        process.exit(1);
    }
}

connectDB();

// Ruta para servir el formulario
app.get('/', (req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
});

// CRUD API
app.get('/api/usuarios', async (_req, res) => {
    try {
        const db = client.db(dbName);
        const usuarios = db.collection('usuarios');
        const listaUsuarios = await usuarios.find({}).sort({ _id: -1 }).toArray();
        res.json(listaUsuarios);
    } catch (err) {
        console.error('Error obteniendo usuarios:', err);
        res.status(500).json({ error: 'Error obteniendo usuarios' });
    }
});

app.get('/api/mongo-status', async (_req, res) => {
    try {
        const status = await getMongoRuntimeStatus();
        res.json(status);
    } catch (err) {
        console.error('Error obteniendo estado de MongoDB:', err);
        res.status(500).json({ error: 'No se pudo obtener el estado de MongoDB' });
    }
});

app.post('/api/usuarios', async (req, res) => {
    try {
        const db = client.db(dbName);
        const usuarios = db.collection('usuarios');
        const nuevoUsuario = buildUsuarioPayload(req.body);

        if (!payloadValido(nuevoUsuario)) {
            return res.status(400).json({ error: 'Datos inválidos o incompletos' });
        }

        const result = await usuarios.insertOne(nuevoUsuario);
        const creado = await usuarios.findOne({ _id: result.insertedId });
        return res.status(201).json(creado);
    } catch (err) {
        console.error('Error insertando usuario:', err);
        return res.status(500).json({ error: 'Error registrando usuario' });
    }
});

app.put('/api/usuarios/:id', async (req, res) => {
    try {
        const { id } = req.params;
        if (!ObjectId.isValid(id)) {
            return res.status(400).json({ error: 'ID inválido' });
        }
        const db = client.db(dbName);
        const usuarios = db.collection('usuarios');
        const usuarioActualizado = buildUsuarioPayload(req.body);

        if (!payloadValido(usuarioActualizado)) {
            return res.status(400).json({ error: 'Datos inválidos o incompletos' });
        }

        const result = await usuarios.updateOne(
            { _id: new ObjectId(id) },
            { $set: usuarioActualizado }
        );

        if (!result.matchedCount) {
            return res.status(404).json({ error: 'Usuario no encontrado' });
        }

        const actualizado = await usuarios.findOne({ _id: new ObjectId(id) });
        return res.json(actualizado);
    } catch (err) {
        console.error('Error actualizando usuario:', err);
        return res.status(500).json({ error: 'Error actualizando usuario' });
    }
});

app.delete('/api/usuarios/:id', async (req, res) => {
    try {
        const { id } = req.params;
        if (!ObjectId.isValid(id)) {
            return res.status(400).json({ error: 'ID inválido' });
        }
        const db = client.db(dbName);
        const usuarios = db.collection('usuarios');
        const result = await usuarios.deleteOne({ _id: new ObjectId(id) });

        if (!result.deletedCount) {
            return res.status(404).json({ error: 'Usuario no encontrado' });
        }

        return res.status(204).send();
    } catch (err) {
        console.error('Error eliminando usuario:', err);
        return res.status(500).json({ error: 'Error eliminando usuario' });
    }
});

// Compatibilidad con submit tradicional
app.post('/submit', async (req, res) => {
    try {
        const db = client.db(dbName);
        const usuarios = db.collection('usuarios');
        const nuevoUsuario = buildUsuarioPayload(req.body);
        if (!payloadValido(nuevoUsuario)) {
            return res.status(400).send('Datos inválidos o incompletos');
        }
        await usuarios.insertOne(nuevoUsuario);
        return res.redirect(303, '/?exito=1');
    } catch (err) {
        console.error('Error insertando usuario:', err);
        return res.status(500).send('Error registrando usuario');
    }
});

app.listen(port, () => {
    console.log(`Servidor corriendo en http://localhost:${port}`);
});