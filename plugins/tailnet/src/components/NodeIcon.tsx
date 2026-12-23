import AppsIcon from '@material-ui/icons/Apps';
import DeviceHubIcon from '@material-ui/icons/DeviceHub';
import DnsIcon from '@material-ui/icons/Dns';
import LaptopIcon from '@material-ui/icons/Laptop';
import PersonIcon from '@material-ui/icons/Person';
import PhoneIcon from '@material-ui/icons/PhoneIphone';
import PublicIcon from '@material-ui/icons/Public';
import { TailnetNode } from '../types';
import { useStyles } from './styles';

function iconFor({ kind, os, tags }: TailnetNode) {
  switch (kind) {
    case 'service':
      return AppsIcon;
    case 'subnet':
      return DeviceHubIcon;
    case 'internet':
      return PublicIcon;
    case 'user':
      return PersonIcon;
    default:
      if (tags.length) return DnsIcon;
      return /^(ios|android)$/i.test(os ?? '') ? PhoneIcon : LaptopIcon;
  }
}

export const NodeIcon = ({
  node,
  className = '',
}: {
  node: TailnetNode;
  className?: string;
}) => {
  const classes = useStyles();
  const Icon = iconFor(node);
  return (
    <span className={`${classes.icon} ${className}`}>
      <Icon aria-hidden />
    </span>
  );
};
