import "./style.css";
import "./results.css";
export const metadata = {
  title: "CAOSCE | Examination management",
  description: "Nursing and Midwifery examination management",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main-content">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
