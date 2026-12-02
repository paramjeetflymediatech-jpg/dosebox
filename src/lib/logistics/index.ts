import { LogisticsProvider } from './types';
import { ShiprocketProvider } from './shiprocket';

export * from './types';
export { ShiprocketProvider } from './shiprocket';

export function getLogisticsProvider(): LogisticsProvider {
  const providerName = process.env.LOGISTICS_PROVIDER || 'shiprocket';

  switch (providerName.toLowerCase()) {
    case 'shiprocket':
    default:
      return new ShiprocketProvider();
  }
}
