import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="gd-main gd-doc" style={{ minHeight: '50vh', alignContent: 'center' }}>
      <h1 className="d">Nothing here.</h1>
      <p>This game or page has ended or never existed.</p>
      <Link href="/gameday" className="gd-pill ink" style={{ justifySelf: 'start', height: 48, padding: '0 22px' }}>Back to the board</Link>
    </main>
  );
}
