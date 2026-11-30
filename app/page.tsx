import { redirect } from 'next/navigation';

// Game day is the product; the Bitcoin bot lives at /bot.
export default function Page() { redirect('/gameday'); }
