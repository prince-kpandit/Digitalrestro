import Workspace from '@/components/Workspace';
import AnalyticsClient from './ui';

export default function AnalyticsPage() {
  return <>
    <Workspace title="Business intelligence" eyebrow="AI-ASSISTED BUSINESS INSIGHTS" items={['Paid sales and order trends','Top-selling menu items','Low-stock warnings','Expense breakdown','Short-term demand estimates']} note="AI-assisted insights use explainable rules over paid orders, configured recipes and current stock. Forecasts are directional estimates, not guaranteed predictions." />
    <AnalyticsClient />
  </>;
}
