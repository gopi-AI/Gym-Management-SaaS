import Stripe from 'stripe';

type Reply = { status: number; body: object; headers?: Record<string, string> } | Error;

export function recordingHttpClient(replies: Reply[]) {
  const invocations: { key: string | undefined; apiVersion: string | undefined; body: string | null; timeout: number }[] = [];
  const client: Stripe.HttpClient = {
    getClientName: () => 'local-recording-transport',
    async makeRequest(_host, _port, _path, _method, rawHeaders, body, _protocol, timeout) {
      const headers = rawHeaders as Record<string, string>;
      invocations.push({ key: headers['Idempotency-Key'], apiVersion: headers['Stripe-Version'], body, timeout });
      const reply = replies.shift();
      if (!reply) throw new Error('Unexpected extra SDK invocation');
      if (reply instanceof Error) throw reply;
      return {
        getStatusCode: () => reply.status,
        getHeaders: () => reply.headers ?? {},
        getRawResponse: () => ({}),
        toStream: () => { throw new Error('Unexpected streamed response'); },
        toJSON: async () => reply.body,
      };
    },
  };
  return { client, invocations };
}
