import { useEffect } from "react";
import { AppShell } from "./components/layout/AppShell";
import { CreateProjectModal } from "./components/projects/CreateProjectModal";
import { Dashboard } from "./pages/Dashboard";
import { FailureAnalysis } from "./pages/FailureAnalysis";
import { ManualFlight } from "./pages/ManualFlight";
import { ModelWorkspace } from "./pages/ModelWorkspace";
import { Parameters } from "./pages/Parameters";
import { Projects } from "./pages/Projects";
import { Reports } from "./pages/Reports";
import { Results } from "./pages/Results";
import { TestLaboratory } from "./pages/TestLaboratory";
import { useAppStore } from "./store/useAppStore";

export function App() {
  const { activeSection, fetchInitialData } = useAppStore();

  useEffect(() => {
    void fetchInitialData();
  }, [fetchInitialData]);

  const renderPage = () => {
    switch (activeSection) {
      case "dashboard":
        return <Dashboard />;
      case "projects":
        return <Projects />;
      case "model-workspace":
        return <ModelWorkspace />;
      case "parameters":
        return <Parameters />;
      case "test-laboratory":
        return <TestLaboratory />;
      case "results":
        return <Results />;
      case "fly-drone":
        return <ManualFlight />;
      case "failure-analysis":
        return <FailureAnalysis />;
      case "reports":
        return <Reports />;
    }
  };

  return (
    <>
      <AppShell>{renderPage()}</AppShell>
      <CreateProjectModal />
    </>
  );
}

export default App;
