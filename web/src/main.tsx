import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
function App() {
  return (
    <main>
      <header>
        NORDVA <span>RETAIL INTELLIGENCE</span>
      </header>
      <p className="eyebrow">P01 / FOUNDATION</p>
      <h1>
        A considered start.
        <br />A measurable future.
      </h1>
      <p className="intro">
        Inventory intelligence for a fictional Scandinavian retailer. The
        engineering foundation is ready for review.
      </p>
      <section aria-label="Execution safeguards">
        <article>
          <b>Offline</b>
          <p>Deterministic model mock</p>
        </article>
        <article>
          <b>Zero spend</b>
          <p>Paid execution disabled</p>
        </article>
        <article>
          <b>Human control</b>
          <p>External campaign writes disabled</p>
        </article>
      </section>
      <aside>
        Foundation preview · Synthetic data only · Campaign features arrive in
        later phases
      </aside>
      <footer>
        Independent proof of concept. No affiliation with any real retailer.
      </footer>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
