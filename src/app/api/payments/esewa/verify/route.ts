import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({
    error: 'Online payments are disabled. Please complete digital payments directly at the restaurant counter.',
  }, { status: 410 });
}
