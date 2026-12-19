// Ícono: corchea blanca + flechas amarillas (subir/bajar) sobre azul oscuro.
// escala < 1 deja margen para la versión "maskable" (zona segura circular).
export function iconoSVG(escala = 1, redondeado = false) {
  const t = (1 - escala) * 256;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" ${redondeado ? 'rx="96"' : ''} fill="#0b3a7e"/>
  <g transform="translate(${t} ${t}) scale(${escala})">
    <ellipse cx="176" cy="372" rx="70" ry="52" transform="rotate(-22 176 372)" fill="#fff"/>
    <rect x="218" y="96" width="32" height="270" fill="#fff"/>
    <path d="M250 96 C270 160 352 170 340 262 C330 210 290 196 250 190 Z" fill="#fff"/>
    <path d="M400 92 L464 182 L424 182 L424 236 L376 236 L376 182 L336 182 Z" fill="#ffd400"/>
    <path d="M400 420 L464 330 L424 330 L424 276 L376 276 L376 330 L336 330 Z" fill="#ffd400"/>
  </g>
</svg>`;
}
