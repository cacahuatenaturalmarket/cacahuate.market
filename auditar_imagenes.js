const fs = require('fs');

const ARCHIVO_CATALOGO = 'productos.json';
const ARCHIVO_REPORTE = 'reporte_imagenes.csv';
const CONCURRENCIA = 6;
const TIMEOUT_MS = 8000;
const UMBRAL_LENTO_MS = 2000;
const UMBRAL_PESO_KB = 500;

async function revisarUrl(url) {
    const inicio = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
        // Primero intentamos HEAD (más rápido); si el servidor no lo soporta (405/403), usamos GET
        let res = await fetch(url, {
            method: 'HEAD',
            signal: controller.signal,
            headers: { 'User-Agent': 'Mozilla/5.0' }
        });

        if (res.status === 405 || res.status === 403 || res.status === 400) {
            res = await fetch(url, {
                method: 'GET',
                signal: controller.signal,
                headers: { 'User-Agent': 'Mozilla/5.0' }
            });
        }

        const tiempoMs = Date.now() - inicio;
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        const contentLength = parseInt(res.headers.get('content-length') || '0', 10);
        const pesoKB = contentLength > 0 ? Math.round(contentLength / 1024) : null;

        clearTimeout(timer);

        if (!res.ok) {
            return { estado: 'ROTA', detalle: `HTTP ${res.status}`, tiempoMs, pesoKB };
        }
        if (contentType && !contentType.startsWith('image/')) {
            return { estado: 'ROTA', detalle: `No es imagen (${contentType})`, tiempoMs, pesoKB };
        }
        if (tiempoMs > UMBRAL_LENTO_MS) {
            return { estado: 'LENTA', detalle: `${tiempoMs} ms`, tiempoMs, pesoKB };
        }
        if (pesoKB && pesoKB > UMBRAL_PESO_KB) {
            return { estado: 'PESADA', detalle: `${pesoKB} KB`, tiempoMs, pesoKB };
        }

        return { estado: 'OK', detalle: 'OK', tiempoMs, pesoKB };
    } catch (err) {
        clearTimeout(timer);
        const motivo = err.name === 'AbortError' ? `Timeout (>${TIMEOUT_MS / 1000}s)` : err.message;
        return { estado: 'ROTA', detalle: motivo, tiempoMs: Date.now() - inicio, pesoKB: null };
    }
}

async function main() {
    if (!fs.existsSync(ARCHIVO_CATALOGO)) {
        console.error(`❌ No se encontró ${ARCHIVO_CATALOGO}`);
        process.exit(1);
    }

    const data = JSON.parse(fs.readFileSync(ARCHIVO_CATALOGO, 'utf-8'));
    const tareas = [];

    for (const [categoriaId, productos] of Object.entries(data.products || {})) {
        for (const prod of productos) {
            const imgs = Array.isArray(prod.img) ? prod.img : (prod.img ? [prod.img] : []);
            if (imgs.length === 0) {
                tareas.push({ categoriaId, nombre: prod.name, url: '' });
            } else {
                imgs.forEach((url) => tareas.push({ categoriaId, nombre: prod.name, url }));
            }
        }
    }

    console.log(`🔍 Auditando ${tareas.length} imágenes (concurrencia: ${CONCURRENCIA})...`);

    const resultados = [];
    let procesadas = 0;

    async function worker(cola) {
        while (cola.length > 0) {
            const item = cola.shift();
            let res;
            if (!item.url) {
                res = { estado: 'SIN_URL', detalle: 'Sin imagen asignada', tiempoMs: 0, pesoKB: null };
            } else {
                res = await revisarUrl(item.url);
            }
            resultados.push({ ...item, ...res });
            procesadas++;
            if (procesadas % 50 === 0 || procesadas === tareas.length) {
                console.log(`   Progreso: ${procesadas}/${tareas.length}`);
            }
        }
    }

    const cola = [...tareas];
    await Promise.all(Array.from({ length: CONCURRENCIA }, () => worker(cola)));

    const rotas = resultados.filter((r) => r.estado === 'ROTA' || r.estado === 'SIN_URL');
    const lentas = resultados.filter((r) => r.estado === 'LENTA');
    const pesadas = resultados.filter((r) => r.estado === 'PESADA');

    // Guardar CSV solo con las que requieren atención
    const problemas = [...rotas, ...lentas, ...pesadas];
    const csvLineas = ['estado,categoria,producto,detalle,tiempo_ms,peso_kb,url'];
    problemas.forEach((p) => {
        const escapar = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        csvLineas.push([
            escapar(p.estado),
            escapar(p.categoriaId),
            escapar(p.nombre),
            escapar(p.detalle),
            p.tiempoMs,
            p.pesoKB ?? '',
            escapar(p.url)
        ].join(','));
    });

    fs.writeFileSync(ARCHIVO_REPORTE, csvLineas.join('\n'), 'utf-8');

    console.log('\n================= RESUMEN =================');
    console.log(`✅ OK:       ${resultados.length - problemas.length}`);
    console.log(`❌ Rotas:    ${rotas.length}`);
    console.log(`🐢 Lentas:   ${lentas.length} (>${UMBRAL_LENTO_MS} ms)`);
    console.log(`📦 Pesadas:  ${pesadas.length} (>${UMBRAL_PESO_KB} KB)`);
    console.log(`📄 Reporte guardado en: ${ARCHIVO_REPORTE}`);
}

main();