import {StrictMode} from "react";
import {createRoot} from "react-dom/client";
import App from "./App";
import {WalletProvider} from "./hooks/useWallet";
import {PresaleProvider} from "./hooks/usePresale";
import {TxProvider} from "./hooks/useTx";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WalletProvider>
      <PresaleProvider>
        <TxProvider>
          <App />
        </TxProvider>
      </PresaleProvider>
    </WalletProvider>
  </StrictMode>,
);
