export type NoteTemplateId = 'blank' | 'tasks' | 'bills' | 'meeting';

export interface NoteTemplate {
  id: NoteTemplateId;
  label: string;
  description: string;
  defaultTitle: string;
  tags: string[];
  hasChecklist: boolean;
  contentHtml: string;
}

export const NOTE_TEMPLATES: NoteTemplate[] = [
  {
    id: 'blank',
    label: 'Nota em branco',
    description: 'Página limpa para escrever livremente',
    defaultTitle: 'Nova nota',
    tags: [],
    hasChecklist: false,
    contentHtml: '<p></p>',
  },
  {
    id: 'tasks',
    label: 'Lista de tarefas',
    description: 'Checklist pronta para marcar pendências',
    defaultTitle: 'Lista de tarefas',
    tags: ['tarefas'],
    hasChecklist: true,
    contentHtml:
      '<h2>Pendências</h2>' +
      '<div class="nv-todo" data-checked="false"><input type="checkbox" /> <span class="nv-todo-text">Prioridade 1</span></div>' +
      '<div class="nv-todo" data-checked="false"><input type="checkbox" /> <span class="nv-todo-text">Prioridade 2</span></div>' +
      '<div class="nv-todo" data-checked="false"><input type="checkbox" /> <span class="nv-todo-text">Prioridade 3</span></div>' +
      '<p><br></p>',
  },
  {
    id: 'bills',
    label: 'Controle de contas',
    description: 'Tabela organizada para vencimentos e valores',
    defaultTitle: 'Controle de contas',
    tags: ['financeiro'],
    hasChecklist: true,
    contentHtml:
      '<h2>Resumo mensal</h2>' +
      '<table><thead><tr><th>Conta / Cartão</th><th>Vencimento</th><th>Valor</th><th>Situação</th></tr></thead>' +
      '<tbody>' +
      '<tr><td>Energia / Água</td><td>Dia 10</td><td>R$ 0,00</td><td>A pagar</td></tr>' +
      '<tr><td>Internet / Celular</td><td>Dia 15</td><td>R$ 0,00</td><td>A pagar</td></tr>' +
      '<tr><td>Cartão de crédito</td><td>Dia 20</td><td>R$ 0,00</td><td>Em aberto</td></tr>' +
      '</tbody></table>' +
      '<h2>Lembretes</h2>' +
      '<div class="nv-todo" data-checked="false"><input type="checkbox" /> <span class="nv-todo-text">Conferir comprovantes pagos</span></div>',
  },
  {
    id: 'meeting',
    label: 'Ata de reunião',
    description: 'Pauta, decisões e próximos passos',
    defaultTitle: 'Ata de reunião',
    tags: ['reuniao'],
    hasChecklist: true,
    contentHtml:
      '<p><strong>Data:</strong> Hoje · <strong>Participantes:</strong> </p>' +
      '<h2>Tópicos discutidos</h2>' +
      '<ul><li>Ponto principal 1</li><li>Ponto principal 2</li></ul>' +
      '<h2>Próximos passos</h2>' +
      '<div class="nv-todo" data-checked="false"><input type="checkbox" /> <span class="nv-todo-text">Definir responsável e prazo</span></div>',
  },
];

export function getNoteTemplate(id?: NoteTemplateId): NoteTemplate {
  return NOTE_TEMPLATES.find((t) => t.id === id) || NOTE_TEMPLATES[0];
}

const WEEKDAYS_PT = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

function escapeHtmlSnippet(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function applyTemplateVariables(
  templateText: string,
  titleValue = '',
  options?: { escapeForHtml?: boolean; now?: Date }
): string {
  const now = options?.now ?? new Date();
  const dateStr = now.toLocaleDateString('pt-BR');
  const timeStr = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const weekdayStr = WEEKDAYS_PT[now.getDay()] || '';
  const safeTitle = options?.escapeForHtml ? escapeHtmlSnippet(titleValue) : titleValue;

  return templateText
    .replace(/\{\{\s*data\s*\}\}/gi, dateStr)
    .replace(/\{\{\s*hora\s*\}\}/gi, timeStr)
    .replace(/\{\{\s*dia(?:\s+|_)da(?:\s+|_)semana\s*\}\}/gi, weekdayStr)
    .replace(/\{\{\s*t[ií]tulo\s*\}\}/gi, safeTitle);
}
