import { PhotoWarning } from './review-pixels';

export const WARNING_TEXT: Readonly<Record<PhotoWarning, string>> = {
  dark: 'Salió oscura. ¿Tomar otra?',
  blurry: 'Salió borrosa. ¿Tomar otra?',
};
