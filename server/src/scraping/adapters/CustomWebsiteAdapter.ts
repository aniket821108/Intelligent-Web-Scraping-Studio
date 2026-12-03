import customConfig from '../../config/adapters/custom.json';
import { AdapterConfigJson, BaseWebsiteAdapter } from './BaseAdapter';

export class CustomWebsiteAdapter extends BaseWebsiteAdapter {
  constructor() {
    super(customConfig as AdapterConfigJson);
  }
}
