import movieConfig from '../../config/adapters/movie_catalogue.json';
import { AdapterConfigJson, BaseWebsiteAdapter } from './BaseAdapter';

export class MovieCatalogueAdapter extends BaseWebsiteAdapter {
  constructor() {
    super(movieConfig as AdapterConfigJson);
  }
}
