import { AssistantContext } from 'assistant-contract';

export interface AssistantReply {
  text: string;
  navigateTo?: string;
}

interface Policy {
  product: string;
  premium: number;
}

/** Stand-in for a real LLM backend: answers purely based on the received host context. */
export function mockReply(question: string, context: AssistantContext | null): AssistantReply {
  const q = question.toLowerCase();
  if (!context) {
    if (q.includes('what can') || q.includes('help')) {
      return {
        text: 'Standalone I can only chat in general threads. Embedded in a host app I follow your page, read its context and can navigate it for you.',
      };
    }
    return {
      text: 'I am running as the standalone harness, there is no host page and no context. Open me from the host app to get page aware answers.',
    };
  }

  const navigation = q.match(/(?:go to|open|show)\s+(dashboard|customers|claims)/);
  if (navigation) {
    return { text: `Sure, opening ${navigation[1]} for you.`, navigateTo: `/${navigation[1]}` };
  }

  const { route, feature, host } = context;
  if (q.includes('where') || q.includes('context')) {
    return {
      text: `You are in ${host.name} v${host.version} (${host.environment}) on "${route.title}" (${route.url}), feature "${route.feature ?? 'unknown'}".`,
    };
  }

  const customer = feature['customer'] as { name: string; policies: Policy[] } | null | undefined;
  if (customer) {
    const total = customer.policies.reduce((sum, policy) => sum + policy.premium, 0);
    return {
      text: `${customer.name} has ${customer.policies.length} policies (${customer.policies
        .map((policy) => policy.product)
        .join(', ')}), total premium CHF ${total} / year.`,
    };
  }

  const claims = feature['claims'] as { status: string; amount: number }[] | undefined;
  if (claims) {
    const open = claims.filter((claim) => claim.status !== 'closed');
    return {
      text: `There are ${open.length} unresolved claims worth CHF ${open.reduce((s, c) => s + c.amount, 0)}. Team: ${feature['team'] ?? 'n/a'}.`,
    };
  }

  const visible = feature['visibleCustomers'] as { name: string }[] | undefined;
  if (visible) {
    return {
      text: feature['search']
        ? `Your search "${feature['search']}" matches ${visible.length} customers: ${visible.map((c) => c.name).join(', ')}.`
        : `You see ${visible.length} customers. Type in the search to narrow it down.`,
    };
  }

  const kpis = feature['kpis'] as { customers: number; openClaims: number } | undefined;
  if (kpis) {
    return { text: `Today: ${kpis.customers} customers and ${kpis.openClaims} open claims.` };
  }

  return { text: `I can see you are on ${route.url}. Ask me "where am I?" or "go to claims".` };
}

export function suggestions(context: AssistantContext | null): string[] {
  switch (context?.route.feature) {
    case 'customers':
      return context.route.params['id']
        ? ['Summarize this customer', 'Go to claims']
        : ['How many customers do I see?', 'Where am I?'];
    case 'claims':
      return ['Summarize open claims', 'Go to customers'];
    default:
      return context ? ['Where am I?', 'Show customers'] : ['What can you do?', 'Where am I?'];
  }
}
