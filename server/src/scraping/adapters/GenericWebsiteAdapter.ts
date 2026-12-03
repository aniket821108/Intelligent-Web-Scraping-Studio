import genericConfig from '../../config/adapters/generic.json';
import { AdapterConfigJson, BaseWebsiteAdapter } from './BaseAdapter';

export class GenericWebsiteAdapter extends BaseWebsiteAdapter {
  constructor() {
    super(genericConfig as AdapterConfigJson);
  }
}
