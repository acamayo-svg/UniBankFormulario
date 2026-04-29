const {MongoClient, ObjectId} = require('mongodb')

const url = 'mongodb://localhost:27017';
const client = new MongoClient(url);
const dbName = 'test'


async function main(){
    try{
        await client.connect();
        console.log('Conectado exitosamente al servidor');
        const db = client.db(dbName);

        const collectionName = 'usuarios';
        const existing = await db.listCollections({ name: collectionName }).toArray();

        if (!existing.length) {
            await db.createCollection(collectionName, {
                validator: {
                    $jsonSchema: {
                        bsonType: 'object',
                        required: ['nombre', 'email', 'edad'],
                        properties: {
                            nombre: {
                                bsonType: 'string',
                                description: 'Debe ser el nombre del usuario'
                            },
                            email: {
                                bsonType: 'string',
                                pattern: '^.+@.+$',
                                description: 'Debe ser un email válido'
                            },
                            edad: {
                                bsonType: 'int',
                                minimum: 0,
                                description: 'Debe ser la edad del usuario'
                            }
                        }
                    }
                }
            });
            console.log('Colección usuarios creada con validación de campos.');
        } else {
            console.log('La colección usuarios ya existe.');
        }

        const usuarios = db.collection(collectionName);

    }catch(err){
        console.log('Error',err)

    } finally{
        await client.close();
    }
}

main();