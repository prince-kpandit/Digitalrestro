export default async function PaymentResult({ searchParams }: { searchParams: Promise<{status?:string}> }) {
 const {status}=await searchParams;
 const messages:Record<string,string>={success:"Payment verified successfully.",pending:"Payment is pending. Please ask staff to verify before leaving.",failed:"Payment was not completed.",verification_failed:"We could not verify this payment. Do not retry until the payment status is checked."};
 return <main className="mx-auto max-w-lg p-8"><h1 className="text-2xl font-bold">Payment status</h1><p className="mt-4">{messages[status??""]??"Payment status unavailable."}</p></main>;
}
