import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <main className="home">
      <div className="card">
        <h2>Page not found</h2>
        <p className="muted">This address does not exist.</p>
        <Link className="button primary" to="/">
          Go to the home page
        </Link>
      </div>
    </main>
  );
}
