import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json({
    error: 'Online payments are disabled. Please pay cash or visit the restaurant counter for digital payments.',
  }, { status: 410 });
}
