import { ConfigAppSDK } from '@contentful/app-sdk';
import { useSDK } from '@contentful/react-apps-toolkit';
import { AppConfigScreen } from '../features/config';

/** App config location — delegates to the config feature. */
const ConfigScreen = () => <AppConfigScreen sdk={useSDK<ConfigAppSDK>()} />;

export default ConfigScreen;
