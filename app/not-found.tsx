import { redirect } from 'next/navigation';

// Everything lives under /gameday; an unknown address goes to the board's own branded "not found".
export default function NotFound() {
  redirect('/gameday/not-here');
}
