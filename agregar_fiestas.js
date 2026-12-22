// agregar_fiestas.js (Versión 2.1 - Fix detección Bandeja A / B / C + Pan Dulce 2 en 1)
// Uso:
//   1) Copiá las 4 fotos (.jpeg) en la carpeta raíz del proyecto (o en img/fiestas/)
//   2) Corré: node agregar_fiestas.js

const fs = require('fs');
const path = require('path');

const ARCHIVO_CATALOGO = 'productos.json';
const ARCHIVO_BACKUP = 'productos.backup-fiestas.json';
const CARPETA_SALIDA = path.join('img', 'productos');

let sharp = null;
try {
    sharp = require('sharp');
} catch {
    sharp = null;
}

function normalizarNombre(str) {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '');
}

function buscarArchivoImagen(palabrasClave, sufijoFinal = '') {
    const carpetas = ['.', path.join('img', 'fiestas'), 'img'];
    for (const dir of carpetas) {
        if (!fs.existsSync(dir)) continue;
        const archivos = fs.readdirSync(dir);
        for (const arch of archivos) {
            if (!/\.(jpe?g|png|webp)$/i.test(arch)) continue;
            const nombreSinExt = path.parse(arch).name;
            const norm = normalizarNombre(nombreSinExt);
            const coincideClaves = palabrasClave.every(kw => norm.includes(kw));
            const coincideSufijo = !sufijoFinal || norm.endsWith(sufijoFinal);
            if (coincideClaves && coincideSufijo) {
                return path.join(dir, arch);
            }
        }
    }
    return null;
}

async function procesarImagen(rutaOrigen, nombreSalida, recortarCaptura = false) {
    fs.mkdirSync(CARPETA_SALIDA, { recursive: true });
    const destinoWebp = path.join(CARPETA_SALIDA, `${nombreSalida}.webp`);

    if (!rutaOrigen) {
        console.log(`⚠️  No se encontró la foto original para "${nombreSalida}". Podés agregarla después.`);
        return destinoWebp.replace(/\\/g, '/');
    }

    if (sharp) {
        let img = sharp(rutaOrigen).rotate();
        if (recortarCaptura) {
            const meta = await img.metadata();
            if (meta.width && meta.height && meta.height > meta.width * 1.6) {
                const top = Math.round(meta.height * 0.229);
                const height = Math.round(meta.height * 0.542);
                img = img.extract({ left: 0, top, width: meta.width, height });
            }
        }
        await img
            .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 85 })
            .toFile(destinoWebp);
        console.log(`✅ Imagen optimizada: ${rutaOrigen} -> ${destinoWebp}`);
        return destinoWebp.replace(/\\/g, '/');
    } else {
        const ext = path.extname(rutaOrigen).toLowerCase() || '.jpg';
        const destinoRaw = path.join(CARPETA_SALIDA, `${nombreSalida}${ext}`);
        fs.copyFileSync(rutaOrigen, destinoRaw);
        console.log(`✅ Imagen copiada (sin sharp): ${destinoRaw}`);
        return destinoRaw.replace(/\\/g, '/');
    }
}

async function main() {
    if (!fs.existsSync(ARCHIVO_CATALOGO)) {
        throw new Error(`No se encontró ${ARCHIVO_CATALOGO} en esta carpeta.`);
    }

    const rutaSalada = buscarArchivoImagen(['bandeja'], 'a');
    const rutaMixta = buscarArchivoImagen(['bandeja'], 'b');
    const rutaEspecial = buscarArchivoImagen(['bandeja'], 'c');
    const rutaPanDulce = buscarArchivoImagen(['pan', 'dulce']);

    const imgSalada = await procesarImagen(rutaSalada, 'especial-fiestas-bandeja-salada', false);
    const imgMixta = await procesarImagen(rutaMixta, 'especial-fiestas-bandeja-mixta', false);
    const imgEspecial = await procesarImagen(rutaEspecial, 'especial-fiestas-bandeja-especial', false);
    const imgPanDulce = await procesarImagen(rutaPanDulce, 'especial-fiestas-pan-dulce-mylen', true);

    const catalogoRaw = fs.readFileSync(ARCHIVO_CATALOGO, 'utf-8');
    const catalogo = JSON.parse(catalogoRaw);

    // 1. Asegurar categoría "especial-fiestas" al principio de categories
    if (!Array.isArray(catalogo.categories)) catalogo.categories = [];
    const yaExisteCat = catalogo.categories.some(c => c.id === 'especial-fiestas');
    if (!yaExisteCat) {
        catalogo.categories.unshift({
            id: 'especial-fiestas',
            title: 'Especial Fiestas'
        });
    }

    // 2. Cargar los 4 productos navideños (Pan Dulce 2 en 1 con variantes seleccionables)
    if (!catalogo.products) catalogo.products = {};
    catalogo.products['especial-fiestas'] = [
        {
            name: 'Bandeja Salada Navideña',
            price: 9500,
            desc: 'Ideal para compartir en estas fiestas. Incluye: Maní tostado salado, Mix salado, Maíz frito clásico, Maíz frito mostaza y miel, Maní japonés y Maní sabor pizza. (Precio Efectivo $9.500 · Transferencia $11.500).',
            img: [imgSalada],
            stock: true
        },
        {
            name: 'Bandeja Mixta Navideña',
            price: 14000,
            desc: 'Dulzura y variedad en una sola bandeja. Incluye: Rocklets, Marroc, Cereal de chocolate, Garrapiñada, Mix premium y Mix Cacahuate. (Precio Efectivo $14.000 · Transferencia $16.500).',
            img: [imgMixta],
            stock: true
        },
        {
            name: 'Bandeja Especial Navideña',
            price: 17500,
            desc: 'Dulzura y sabor en una sola bandeja. Incluye: Rocklets, Bananita con chocolate, Maní con chocolate, Almendra con chocolate, Cereal de chocolate y Marroc. (Precio Efectivo $17.500 · Transferencia $19.500).',
            img: [imgEspecial],
            stock: true
        },
        {
            name: 'Pan Dulce Mylen Edición Limitada',
            price: 3600,
            desc: 'Edición Limitada Mylen 1995. Tradición y sabor en cada porción. Elegí tu variedad: Chips de Chocolate (360g) o Con Frutas (400g).',
            variants: ['Chips de Chocolate (360g)', 'Con Frutas (400g)'],
            img: [imgPanDulce],
            stock: true
        }
    ];

    fs.writeFileSync(ARCHIVO_BACKUP, catalogoRaw, 'utf-8');
    fs.writeFileSync(ARCHIVO_CATALOGO, JSON.stringify(catalogo, null, 2), 'utf-8');

    console.log(`\n💾 Copia de seguridad guardada en ${ARCHIVO_BACKUP}.`);
    console.log('✅ ¡Listo! Se cargó la sección "Especial Fiestas" (con Pan Dulce 2 en 1) en productos.json.');
}

main().catch(err => {
    console.error('⛔ Error:', err.message);
    process.exit(1);
});