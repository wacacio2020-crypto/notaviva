import { sanitizeHtml } from './noteHelpers';

export interface ExtractedTaskItem {
  index: number;
  text: string;
  checked: boolean;
}

export function extractChecklistItems(contentHtml: string): ExtractedTaskItem[] {
  if (!contentHtml) return [];
  const doc = new DOMParser().parseFromString(contentHtml, 'text/html');
  const checkboxes = Array.from(doc.querySelectorAll('input[type="checkbox"]'));
  const items: ExtractedTaskItem[] = [];

  checkboxes.forEach((cb, index) => {
    const htmlCb = cb as HTMLInputElement;
    const todoRow = cb.closest('.nv-todo');
    const checked =
      htmlCb.hasAttribute('checked') ||
      htmlCb.checked ||
      todoRow?.getAttribute('data-checked') === 'true';

    let labelText = '';
    if (todoRow) {
      const span = todoRow.querySelector('.nv-todo-text') || todoRow.querySelector('span');
      if (span) {
        labelText = (span.textContent || '').trim();
      } else {
        labelText = (todoRow.textContent || '').trim();
      }
    } else if (cb.parentElement) {
      labelText = (cb.parentElement.textContent || '').trim();
    }

    items.push({
      index,
      text: labelText || `Tarefa ${index + 1}`,
      checked,
    });
  });

  return items;
}

export function toggleChecklistItemInHtml(
  contentHtml: string,
  checkboxIndex: number,
  nextChecked: boolean
): string {
  const doc = new DOMParser().parseFromString(contentHtml || '<p></p>', 'text/html');
  const checkboxes = Array.from(doc.querySelectorAll('input[type="checkbox"]'));
  const target = checkboxes[checkboxIndex];
  if (!target) return contentHtml;

  if (nextChecked) {
    target.setAttribute('checked', 'checked');
  } else {
    target.removeAttribute('checked');
  }

  const todoRow = target.closest('.nv-todo');
  if (todoRow) {
    todoRow.setAttribute('data-checked', nextChecked ? 'true' : 'false');
  }

  return sanitizeHtml(doc.body.innerHTML || '<p></p>');
}
