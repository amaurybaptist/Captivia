'use client';

import { ErrorNotice, type ErrorNoticeProps } from '@/components/ErrorNotice';
import { APP_HOME_PATH } from '@/lib/config';

/** Erreur d'une page de l'app : la navigation reste en place. */
export default function AppError(props: Omit<ErrorNoticeProps, 'homeHref'>) {
  return <ErrorNotice {...props} homeHref={APP_HOME_PATH} />;
}
