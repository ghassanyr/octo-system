import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ToastProvider, ToastViewport } from './components/Toasts';
import { ArchivedPage } from './pages/ArchivedPage';
import { InboxPage } from './pages/InboxPage';
import { ProjectPage } from './pages/ProjectPage';
import { ReviewPage } from './pages/ReviewPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 4_000,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<InboxPage />} />
              <Route path="/p/:projectId" element={<ProjectPage />} />
              <Route path="/review" element={<ReviewPage />} />
              <Route path="/archived" element={<ArchivedPage />} />
            </Route>
          </Routes>
          <ToastViewport />
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}
