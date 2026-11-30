// Devuelve las 3 noticias más recientes de noticias.unad.edu.co (vía su RSS).
// La página la consume en /api/noticias. Netlify guarda la respuesta en caché 1 hora.

const FEED = 'https://noticias.unad.edu.co/index.php/unad-noticias/todas?format=feed&type=rss';
const EXCLUIR = /bolet[ií]n semanal|opini[oó]n/i; // fuera boletines y columnas de opinión
const CANTIDAD = 3;

const decode = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();

const BASE = 'https://noticias.unad.edu.co';
const IMG_OK = /\.(jpe?g|png|webp|gif)$/i;

// Normaliza una ruta de imagen de Joomla: quita "#joomlaImage://...", hace absoluta y corrige "//".
const limpiarImg = (src) => {
  if (!src) return '';
  src = decode(src).split('#')[0];
  if (src.startsWith('/')) src = BASE + src;
  src = src.replace(/([^:])\/\/+/g, '$1/');
  return IMG_OK.test(src.split('?')[0]) ? src : '';
};

// Si el RSS no trae imagen válida, toma la primera foto de contenido del artículo.
const imagenDelArticulo = async (link) => {
  try {
    const html = await (await fetch(link)).text();
    for (const [tagImg, src] of html.matchAll(/<img[^>]+src="([^"]+)"[^>]*>/g)) {
      // fuera logos/pie de página y las tarjetas de "otras noticias" (card-img-top)
      if (/\/images\/(footer|logo|icon)/i.test(src) || /card-img-top/.test(tagImg)) continue;
      const ok = limpiarImg(src);
      if (ok && /\/images\/\d{4}\//.test(ok)) return ok;
    }
  } catch {}
  return '';
};

const campo = (item, tag) => {
  const m = item.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return m ? decode(m[1]) : '';
};

export default async () => {
  try {
    const res = await fetch(FEED, { headers: { 'User-Agent': 'VidaAcademica-Noticias/1.0' } });
    if (!res.ok) throw new Error(`RSS respondió ${res.status}`);
    const xml = await res.text();

    const noticias = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
      .map(([, item]) => {
        const img = (campo(item, 'description').match(/<img[^>]+src="([^"]+)"/) || [])[1] || '';
        return {
          title: campo(item, 'title'),
          link: campo(item, 'link'),
          date: new Date(campo(item, 'pubDate')).toISOString(),
          img: limpiarImg(img),
        };
      })
      .filter((n) => n.title && n.link.startsWith(BASE + '/') && !EXCLUIR.test(n.title))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, CANTIDAD);

    if (!noticias.length) throw new Error('RSS sin noticias');

    await Promise.all(noticias.filter((n) => !n.img).map(async (n) => { n.img = await imagenDelArticulo(n.link); }));

    return Response.json(noticias, {
      headers: {
        'Cache-Control': 'public, max-age=300',
        'Netlify-CDN-Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      },
    });
  } catch (err) {
    // 502 → la página conserva las tarjetas fijas que trae el HTML
    return Response.json({ error: String(err.message || err) }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
};

export const config = { path: '/api/noticias' };
