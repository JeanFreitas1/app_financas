/**
 * O <Valor> quebra o dinheiro em <span>s (símbolo e centavos rebaixados), então
 * getByText("R$ 100,00") não acha — o Testing Library exige o texto num só nó.
 * Este matcher compara o textContent do nó raiz .valor ignorando espaços (o
 * formatCents usa NBSP, o CSS cria o respiro do símbolo com margin).
 */
export function valorText(esperado: string) {
  const limpa = (s: string) => s.replace(/[\s ]/g, "");
  const alvo = limpa(esperado);
  return (_conteudo: string, el: Element | null) =>
    el instanceof HTMLElement &&
    el.classList.contains("valor") &&
    limpa(el.textContent ?? "") === alvo;
}
