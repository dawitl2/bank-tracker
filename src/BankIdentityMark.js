import { FiCreditCard } from "react-icons/fi";
import "./BankIdentityMark.css";

const logos = {
  bank_of_abyssinia: "/bank-logos/bank-of-abyssinia.webp",
  telebirr: "/bank-logos/telebirr.webp",
  apollo: "/bank-logos/apollo.webp",
  dashen: "/bank-logos/dashen.webp",
  cbe: "/bank-logos/cbe.webp",
  amhara: "/bank-logos/amhara.webp",
  abay: "/bank-logos/abay.webp",
  hibret: "/bank-logos/hibret.webp",
  tsehay: "/bank-logos/tsehay.webp",
  berhan: "/bank-logos/berhan.webp"
};

export default function BankIdentityMark({ bank }) {
  const logo = logos[bank];
  return (
    <span className={`account-identity-mark${logo ? "" : " is-placeholder"}`} aria-hidden="true">
      {logo ? <img src={logo} alt="" /> : <FiCreditCard />}
    </span>
  );
}
