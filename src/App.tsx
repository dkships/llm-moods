import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import AppRoutes from "./AppRoutes";
import ErrorBoundary from "./components/ErrorBoundary";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Live scores update at most every few hours; skip the default
      // refetch-on-focus that would hot-fetch every tab focus.
      refetchOnWindowFocus: false,
    },
  },
});

// No TooltipProvider: nothing in the public route tree renders a <Tooltip>
// (the only Radix tooltip consumers are the unused ui/chart and ui/sidebar
// scaffolds), so it only pulled @radix-ui/react-tooltip into the entry chunk.
const App = () => (
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <ErrorBoundary>
        <AppRoutes />
      </ErrorBoundary>
    </BrowserRouter>
  </QueryClientProvider>
);

export default App;
