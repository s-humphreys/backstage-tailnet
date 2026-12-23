import { ReactRouterV6PageRouter } from '@backstage/frontend-adapter-react-router-v6';
import { TailnetPage } from './TailnetPage';

/** The page for the new frontend system, which has no router of its own. */
export const RoutedTailnetPage = () => (
  <ReactRouterV6PageRouter>
    <TailnetPage />
  </ReactRouterV6PageRouter>
);
