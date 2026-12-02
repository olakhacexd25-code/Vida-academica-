// Devuelve las 3 noticias más recientes de noticias.unad.edu.co (vía su RSS).
// La página la consume en /api/noticias. Netlify guarda la respuesta en caché 1 hora.

import https from 'node:https';
import tls from 'node:tls';

// noticias.unad.edu.co envía un certificado intermedio equivocado (DigiCert TLS RSA SHA256 2020 CA1)
// en lugar del que firmó su certificado. Node no lo completa solo y falla con "fetch failed".
// Añadimos el intermedio correcto, descargado de cacerts.digicert.com (válido hasta 2031-03-29).
// La verificación TLS sigue completa: solo se agrega una pieza de la cadena oficial de DigiCert.
const DIGICERT_GLOBAL_G2_TLS_RSA_SHA256_2020_CA1 = `-----BEGIN CERTIFICATE-----
MIIEyDCCA7CgAwIBAgIQDPW9BitWAvR6uFAsI8zwZjANBgkqhkiG9w0BAQsFADBh
MQswCQYDVQQGEwJVUzEVMBMGA1UEChMMRGlnaUNlcnQgSW5jMRkwFwYDVQQLExB3
d3cuZGlnaWNlcnQuY29tMSAwHgYDVQQDExdEaWdpQ2VydCBHbG9iYWwgUm9vdCBH
MjAeFw0yMTAzMzAwMDAwMDBaFw0zMTAzMjkyMzU5NTlaMFkxCzAJBgNVBAYTAlVT
MRUwEwYDVQQKEwxEaWdpQ2VydCBJbmMxMzAxBgNVBAMTKkRpZ2lDZXJ0IEdsb2Jh
bCBHMiBUTFMgUlNBIFNIQTI1NiAyMDIwIENBMTCCASIwDQYJKoZIhvcNAQEBBQAD
ggEPADCCAQoCggEBAMz3EGJPprtjb+2QUlbFbSd7ehJWivH0+dbn4Y+9lavyYEEV
cNsSAPonCrVXOFt9slGTcZUOakGUWzUb+nv6u8W+JDD+Vu/E832X4xT1FE3LpxDy
FuqrIvAxIhFhaZAmunjZlx/jfWardUSVc8is/+9dCopZQ+GssjoP80j812s3wWPc
3kbW20X+fSP9kOhRBx5Ro1/tSUZUfyyIxfQTnJcVPAPooTncaQwywa8WV0yUR0J8
osicfebUTVSvQpmowQTCd5zWSOTOEeAqgJnwQ3DPP3Zr0UxJqyRewg2C/Uaoq2yT
zGJSQnWS+Jr6Xl6ysGHlHx+5fwmY6D36g39HaaECAwEAAaOCAYIwggF+MBIGA1Ud
EwEB/wQIMAYBAf8CAQAwHQYDVR0OBBYEFHSFgMBmx9833s+9KTeqAx2+7c0XMB8G
A1UdIwQYMBaAFE4iVCAYlebjbuYP+vq5Eu0GF485MA4GA1UdDwEB/wQEAwIBhjAd
BgNVHSUEFjAUBggrBgEFBQcDAQYIKwYBBQUHAwIwdgYIKwYBBQUHAQEEajBoMCQG
CCsGAQUFBzABhhhodHRwOi8vb2NzcC5kaWdpY2VydC5jb20wQAYIKwYBBQUHMAKG
NGh0dHA6Ly9jYWNlcnRzLmRpZ2ljZXJ0LmNvbS9EaWdpQ2VydEdsb2JhbFJvb3RH
Mi5jcnQwQgYDVR0fBDswOTA3oDWgM4YxaHR0cDovL2NybDMuZGlnaWNlcnQuY29t
L0RpZ2lDZXJ0R2xvYmFsUm9vdEcyLmNybDA9BgNVHSAENjA0MAsGCWCGSAGG/WwC
ATAHBgVngQwBATAIBgZngQwBAgEwCAYGZ4EMAQICMAgGBmeBDAECAzANBgkqhkiG
9w0BAQsFAAOCAQEAkPFwyyiXaZd8dP3A+iZ7U6utzWX9upwGnIrXWkOH7U1MVl+t
wcW1BSAuWdH/SvWgKtiwla3JLko716f2b4gp/DA/JIS7w7d7kwcsr4drdjPtAFVS
slme5LnQ89/nD/7d+MS5EHKBCQRfz5eeLjJ1js+aWNJXMX43AYGyZm0pGrFmCW3R
bpD0ufovARTFXFZkAdl9h6g4U5+LXUZtXMYnhIHUfoyMo5tS58aI7Dd8KvvwVVo4
chDYABPPTHPbqjc1qCmBaZx2vN4Ye5DUys/vZwP9BFohFrH/6j/f3IL16/RZkiMN
JCqVJUzKoZHm1Lesh3Sz8W2jmdv51b2EQJ8HmA==
-----END CERTIFICATE-----`;

const agente = new https.Agent({ ca: [...tls.rootCertificates, DIGICERT_GLOBAL_G2_TLS_RSA_SHA256_2020_CA1], keepAlive: true });

// GET de texto con la cadena de certificados completa (sigue hasta 3 redirecciones).
const obtener = (url, saltos = 3) =>
  new Promise((resolve, reject) => {
    const req = https.get(url, { agent: agente, headers: { 'User-Agent': 'VidaAcademica-Noticias/1.0' }, timeout: 10000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && saltos > 0) {
        res.resume();
        return resolve(obtener(new URL(res.headers.location, url).href, saltos - 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} en ${url}`));
      }
      res.setEncoding('utf8');
      let cuerpo = '';
      res.on('data', (c) => (cuerpo += c));
      res.on('end', () => resolve(cuerpo));
    });
    req.on('timeout', () => req.destroy(new Error('Tiempo de espera agotado')));
    req.on('error', reject);
  });

// GET binario (imágenes), con la misma cadena de certificados.
const obtenerBinario = (url, saltos = 3) =>
  new Promise((resolve, reject) => {
    const req = https.get(url, { agent: agente, headers: { 'User-Agent': 'VidaAcademica-Noticias/1.0' }, timeout: 10000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && saltos > 0) {
        res.resume();
        const sig = new URL(res.headers.location, url);
        if (sig.origin !== BASE) return reject(new Error('Redirección fuera de noticias.unad.edu.co'));
        return resolve(obtenerBinario(sig.href, saltos - 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('end', () => resolve({ tipo: res.headers['content-type'] || '', cuerpo: Buffer.concat(partes) }));
    });
    req.on('timeout', () => req.destroy(new Error('Tiempo de espera agotado')));
    req.on('error', reject);
  });

const FEED ='https://noticias.unad.edu.co/index.php/unad-noticias/todas?format=feed&type=rss';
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
    const html = await obtener(link);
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

// Las imágenes se sirven desde el propio sitio (/api/noticias/img?u=...). Así el navegador no se
// conecta directo a noticias.unad.edu.co: dentro de la red de la UNAD ese dominio resuelve a una
// IP privada (172.22.x.x) y Chrome bloquea la imagen por "Local Network Access".
const proxyImg = (src) => (src ? `/api/noticias/img?u=${encodeURIComponent(src)}` : '');

const servirImagen = async (req) => {
  let url;
  try {
    url = new URL(new URL(req.url).searchParams.get('u') || '');
  } catch {
    return new Response('URL inválida', { status: 400 });
  }
  // Solo imágenes de noticias.unad.edu.co/images/ (no es un proxy abierto)
  if (url.origin !== BASE || !url.pathname.startsWith('/images/') || !IMG_OK.test(url.pathname)) {
    return new Response('No permitido', { status: 403 });
  }
  try {
    const { tipo, cuerpo } = await obtenerBinario(url.href);
    if (!tipo.startsWith('image/')) return new Response('No es una imagen', { status: 502 });
    return new Response(cuerpo, {
      headers: {
        'Content-Type': tipo,
        'Cache-Control': 'public, max-age=86400',
        'Netlify-CDN-Cache-Control': 'public, s-maxage=604800, stale-while-revalidate=86400',
      },
    });
  } catch {
    return new Response('No se pudo obtener la imagen', { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
};

export default async (req) => {
  if (new URL(req.url).pathname === '/api/noticias/img') return servirImagen(req);
  try {
    const xml = await obtener(FEED);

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
    for (const n of noticias) n.img = proxyImg(n.img);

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

export const config = { path: ['/api/noticias', '/api/noticias/img'] };
