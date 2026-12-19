import type {Metadata} from 'next';
import './globals.css';
export const metadata:Metadata={title:'FinCore | Digital wallet',description:'Simulated digital wallet and ledger assessment platform'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
