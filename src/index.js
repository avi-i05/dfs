import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config({
    path: resolve(dirname(fileURLToPath(import.meta.url)), '.env'),
});

const [{ app }, { default: connectDB }] = await Promise.all([
    import('./app.js'),
    import('./db/index.js'),
]);

const PORT = process.env.PORT || 3000;

connectDB()
    .then(() => {
        app.listen(PORT, () => {
            console.log(`Server is running on port ${PORT}`);
        });
    })
    .catch((err) => {
        console.error('Failed to connect to the database:', err);
        process.exitCode = 1;
    });