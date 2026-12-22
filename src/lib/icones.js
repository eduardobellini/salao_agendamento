import nomes from '../icones/nomes.json'

const incluidos = new Set(nomes)
let completaPedida = false

/**
 * O app embute só os ícones usados no código. Se um serviço cadastrado no banco
 * usar outro, carregamos a fonte completa da CDN — sem travar a abertura.
 * O hash (integrity) faz o navegador recusar o arquivo se ele for alterado;
 * ao trocar de versão, gere o novo sha384.
 */
export function garantirIcones(lista) {
  if (completaPedida || lista.every(n => !n || incluidos.has(n))) return
  completaPedida = true
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = 'https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.49.0/dist/tabler-icons.min.css'
  link.integrity = 'sha384-IcAOG/1tqv9Qnam+j3mZYPAFcNQMnQpMcafc8Nsvd44AUeTCzhUzdQiJkrROmqW6'
  link.crossOrigin = 'anonymous'
  document.head.appendChild(link)
}
