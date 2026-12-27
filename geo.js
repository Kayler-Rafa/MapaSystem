// Georreferenciamento do mapa: liga coordenadas de GPS (lat/lng) a posições
// no desenho (coordenadas do viewBox do Mapa.svg, 750x1000).
// A calibração é uma lista de pontos {x, y, lat, lng} marcados no admin.
// Com 3+ pontos, ajusta uma transformação afim por mínimos quadrados — para
// uma área do tamanho de um bairro, a curvatura da Terra é desprezível.

(function () {
  const M_POR_GRAU_LAT = 111320;

  // Resolve [a, b, c] em w ≈ a*u + b*v + c (u, v já centralizados).
  function ajustar(us, vs, ws) {
    let suu = 0, suv = 0, svv = 0, su = 0, sv = 0, n = us.length;
    let suw = 0, svw = 0, sw = 0;
    for (let i = 0; i < n; i++) {
      const u = us[i], v = vs[i], w = ws[i];
      suu += u * u; suv += u * v; svv += v * v; su += u; sv += v;
      suw += u * w; svw += v * w; sw += w;
    }
    const A = [[suu, suv, su], [suv, svv, sv], [su, sv, n]];
    const B = [suw, svw, sw];
    const det3 = m =>
      m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
      m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
      m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det3(A);
    if (Math.abs(D) < 1e-18) return null;
    const col = k => A.map((row, i) => row.map((x, j) => (j === k ? B[i] : x)));
    return [det3(col(0)) / D, det3(col(1)) / D, det3(col(2)) / D];
  }

  // Monta a transformação a partir dos pontos. Retorna null se faltar ponto
  // ou se eles estiverem alinhados (não definem um plano).
  function criarTransformacao(pontos) {
    if (!Array.isArray(pontos) || pontos.length < 3) return null;
    const mLat = pontos.reduce((s, p) => s + p.lat, 0) / pontos.length;
    const mLng = pontos.reduce((s, p) => s + p.lng, 0) / pontos.length;
    const mx = pontos.reduce((s, p) => s + p.x, 0) / pontos.length;
    const my = pontos.reduce((s, p) => s + p.y, 0) / pontos.length;
    const kLng = Math.cos(mLat * Math.PI / 180);
    // Trabalha em metros (leste/norte) a partir do centro, para ficar bem condicionado
    const E = pontos.map(p => (p.lng - mLng) * M_POR_GRAU_LAT * kLng);
    const N = pontos.map(p => (p.lat - mLat) * M_POR_GRAU_LAT);
    const X = pontos.map(p => p.x - mx);
    const Y = pontos.map(p => p.y - my);

    const fx = ajustar(E, N, X), fy = ajustar(E, N, Y);   // metros -> desenho
    const ge = ajustar(X, Y, E), gn = ajustar(X, Y, N);   // desenho -> metros
    if (!fx || !fy || !ge || !gn) return null;

    const paraMapa = (lat, lng) => {
      const e = (lng - mLng) * M_POR_GRAU_LAT * kLng, n = (lat - mLat) * M_POR_GRAU_LAT;
      return { x: fx[0] * e + fx[1] * n + fx[2] + mx, y: fy[0] * e + fy[1] * n + fy[2] + my };
    };
    // Caminho inverso: posição no desenho -> coordenada real
    const paraGps = (x, y) => {
      const e = ge[0] * (x - mx) + ge[1] * (y - my) + ge[2];
      const n = gn[0] * (x - mx) + gn[1] * (y - my) + gn[2];
      return { lat: n / M_POR_GRAU_LAT + mLat, lng: e / (M_POR_GRAU_LAT * kLng) + mLng };
    };
    // Unidades do desenho por metro (média das duas direções)
    const unidadesPorMetro = (Math.hypot(fx[0], fy[0]) + Math.hypot(fx[1], fy[1])) / 2;

    // Erro de cada ponto, em metros
    const erros = pontos.map((p, i) => {
      const e = ge[0] * X[i] + ge[1] * Y[i] + ge[2];
      const n = gn[0] * X[i] + gn[1] * Y[i] + gn[2];
      return Math.hypot(e - E[i], n - N[i]);
    });
    return { paraMapa, paraGps, unidadesPorMetro, erros, erroMax: Math.max(...erros) };
  }

  // Aceita "-8.1834, -34.9201" (formato do Google Maps) e variações.
  function lerCoordenadas(txt) {
    const nums = String(txt).replace(/[()°]/g, ' ').match(/-?\d+(?:[.,]\d+)?/g);
    if (!nums || nums.length < 2) return null;
    const lat = parseFloat(nums[0].replace(',', '.'));
    const lng = parseFloat(nums[1].replace(',', '.'));
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { lat, lng };
  }

  window.MapaGeo = { criarTransformacao, lerCoordenadas };
})();
