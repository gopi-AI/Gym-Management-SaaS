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

/** Supply the fields an existing successful-response fixture's synthetic provider echoes. */
export function completeSyntheticSuccess(
  recording: ReturnType<typeof recordingHttpClient>, account: string,
): void {
  const send = recording.client.makeRequest.bind(recording.client);
  recording.client.makeRequest = async (...args) => {
    const response = await send(...args);
    if (response.getStatusCode() !== 200) return response;
    const intent = await response.toJSON() as { status?: string };
    if (intent.status !== 'succeeded') return response;
    const request = new URLSearchParams(args[5] ?? '');
    const amount = Number(request.get('amount'));
    return {
      ...response,
      getHeaders: () => ({ ...response.getHeaders(), 'stripe-account': account }),
      toJSON: async () => ({
        ...intent, livemode: false, amount, currency: request.get('currency'), amount_received: amount,
        metadata: {
          organizationId: request.get('metadata[organizationId]'),
          paymentId: request.get('metadata[paymentId]'),
        },
      }),
    };
  };
}
