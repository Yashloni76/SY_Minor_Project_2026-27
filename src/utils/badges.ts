import { DefectStatus, Severity } from '../types/roadsense';

export function getSeverityBadgeClasses(severity: Severity): string {
  switch (severity) {
    case 'High':
      return 'bg-light-severity-high-container dark:bg-dark-severity-high-container text-light-on-severity-high-container dark:text-dark-on-severity-high-container';
    case 'Medium':
      return 'bg-light-severity-medium-container dark:bg-dark-severity-medium-container text-light-on-severity-medium-container dark:text-dark-on-severity-medium-container';
    case 'Low':
      return 'bg-light-severity-low-container dark:bg-dark-severity-low-container text-light-on-severity-low-container dark:text-dark-on-severity-low-container';
  }
}

export function getSeverityDotClasses(severity: Severity): string {
  switch (severity) {
    case 'High':
      return 'bg-severity-high-fill';
    case 'Medium':
      return 'bg-severity-medium-fill';
    case 'Low':
      return 'bg-severity-low-fill';
  }
}

export function getSeverityColorHex(severity: Severity): string {
  switch (severity) {
    case 'High':
      return '#DC2626';
    case 'Medium':
      return '#F97316';
    case 'Low':
      return '#FACC15';
  }
}

export function getStatusBadgeClasses(status: DefectStatus): string {
  switch (status) {
    case 'New':
      return 'bg-light-status-new-container dark:bg-dark-status-new-container text-light-on-status-new-container dark:text-dark-on-status-new-container';
    case 'Under review':
      return 'bg-light-status-review-container dark:bg-dark-status-review-container text-light-on-status-review-container dark:text-dark-on-status-review-container';
    case 'Confirmed':
      return 'bg-light-status-confirmed-container dark:bg-dark-status-confirmed-container text-light-on-status-confirmed-container dark:text-dark-on-status-confirmed-container';
    case 'Repaired':
      return 'bg-light-status-repaired-container dark:bg-dark-status-repaired-container text-light-on-status-repaired-container dark:text-dark-on-status-repaired-container';
    case 'Rejected':
      return 'bg-light-status-rejected-container dark:bg-dark-status-rejected-container text-light-on-status-rejected-container dark:text-dark-on-status-rejected-container';
  }
}
