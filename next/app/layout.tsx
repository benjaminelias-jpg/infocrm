import '../../web/src/index.css';
import '../../web/src/kunfupay/kunfupay.css';

const KFP = process.env.NEXT_PUBLIC_KUNFUPAY === '1' || process.env.NEXT_PUBLIC_KUNFUPAY === 'demo';

export const metadata = { title: KFP ? 'CRM · Kunfupay' : 'InfoCRM' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={KFP ? 'kfp' : undefined} suppressHydrationWarning>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content" />
        <script dangerouslySetInnerHTML={{ __html: "try{var t=localStorage.getItem('infocrm_tema');if(t)document.documentElement.setAttribute('data-theme',t)}catch(e){}" }} />
        {KFP && <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" />}
      </head>
      <body><div id="root">{children}</div></body>
    </html>
  );
}
