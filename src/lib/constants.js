export const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

export const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
]

// Horários disponíveis — altere aqui para mudar os slots oferecidos
export const HOURS = [
  '08:00', '09:00', '10:00', '11:00', '12:00', '13:00',
  '14:00', '15:00', '16:00', '17:00', '18:00',
]

// Uma cor por profissional, em tons apagados que convivem com o vinho da marca.
// As chaves são as gravadas no banco (coluna `funcionarias.cor`).
export const COR_MAP = {
  teal:   { bg: 'bg-[#dde6df]', text: 'text-[#355141]', dot: 'bg-[#7d9a86]' }, // sálvia
  pink:   { bg: 'bg-[#f6d9d5]', text: 'text-[#842635]', dot: 'bg-[#cf7f83]' }, // rosa seco
  purple: { bg: 'bg-[#e7dce5]', text: 'text-[#5a3856]', dot: 'bg-[#9a7795]' }, // ameixa
  amber:  { bg: 'bg-[#f3e4ca]', text: 'text-[#6e4b0d]', dot: 'bg-[#c39a4b]' }, // ocre
}

// Data da última revisão destes textos. Atualize à mão quando mudar o conteúdo
// (antes mostrava sempre a data de hoje, o que não era verdade).
const ATUALIZADO_EM = '21/12/2026'

export const PRIVACY_TEXT = `
**Política de Privacidade**

Última atualização: ${ATUALIZADO_EM}

**1. Dados Coletados**
Coletamos: nome completo, número de WhatsApp, serviço escolhido, profissional preferida, data e horário do agendamento.

**2. Finalidade do Tratamento**
Os dados são utilizados exclusivamente para: (a) confirmar e gerenciar seu agendamento; (b) comunicar-nos sobre seu horário via WhatsApp.

**3. Base Legal (LGPD – Lei 13.709/2018)**
O tratamento se fundamenta na execução de contrato (art. 7º, V) e no legítimo interesse do salão (art. 7º, IX).

**4. Prazo de Guarda**
Seu nome e telefone são apagados automaticamente 30 dias após o atendimento, tanto do nosso sistema quanto da agenda do salão. Depois disso guardamos apenas a data, o serviço e o valor, sem identificação, para controle financeiro.

**5. Compartilhamento**
Seus dados não são vendidos. Eles são acessados pela equipe do salão e ficam armazenados em prestadores de serviço que operam o sistema: Supabase (banco de dados) e Google Agenda (calendário interno do salão, onde seu nome, WhatsApp e serviço aparecem no evento do atendimento).

**6. Seus Direitos**
Você pode solicitar: acesso, correção, exclusão, portabilidade e revogação do consentimento. Entre em contato pelo WhatsApp do salão.

**7. Segurança**
Utilizamos infraestrutura segura (Supabase) com criptografia em trânsito (TLS) e em repouso (AES-256).
`

export const TERMS_TEXT = `
**Termos de Uso**

Última atualização: ${ATUALIZADO_EM}

**1. Agendamento**
Ao confirmar, você reserva um horário exclusivo com a profissional escolhida. O salão se compromete a respeitar o horário agendado.

**2. Cancelamento e Reagendamento**
Cancelamentos devem ser comunicados com pelo menos 2 horas de antecedência via WhatsApp. Faltas sem aviso prévio podem resultar em cobrança de taxa de 50% do valor do serviço.

**3. Preços**
Os preços exibidos são estimativas. O valor final pode variar conforme avaliação da profissional no momento do atendimento.

**4. Atraso do Cliente**
Atrasos superiores a 15 minutos podem resultar em cancelamento automático do horário, a critério do salão.

**5. Responsabilidade**
O salão não se responsabiliza por reações a produtos não informadas previamente. Informe alergias conhecidas ao efetuar o agendamento.

**6. Menores de Idade**
Clientes menores de 18 anos devem estar acompanhados de responsável legal.

**7. Alterações**
Estes termos podem ser alterados a qualquer momento. A versão vigente estará sempre disponível na plataforma de agendamento.
`
